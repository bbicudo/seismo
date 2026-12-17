"""Relatório mensal de tráfego do programa de fansites da CipSoft: monta o texto e envia por e-mail.

O programa pede as estatísticas de tráfego de cada mês até o dia 3 do mês seguinte. Os números vêm das tabelas
site_traffic (por dia) e site_traffic_monthly (visitantes únicos do mês). Os parâmetros ficam no /admin
(grupo "Relatório de tráfego"); a senha do e-mail fica só no servidor, em secrets/smtp_password.
"""

import asyncio
import calendar
import json
import logging
import smtplib
import ssl
from datetime import date, datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import formataddr, formatdate, make_msgid
from pathlib import Path

from psycopg_pool import AsyncConnectionPool
from redis.asyncio import Redis

from .settings import Settings

log = logging.getLogger("seismo.report")

PASSWORD_FILE = Path("/run/secrets/smtp_password")
PREVIEW_KEY = "seismo:report:preview"
TEST_KEY = "seismo:report:test"
TEST_RESULT_KEY = "seismo:report:test_result"
WAIT_KEY = "seismo:report:wait"
MAX_ATTEMPTS = 5


def previous_month(today: date) -> date:
    """Primeiro dia do mês anterior."""
    return (today.replace(day=1) - timedelta(days=1)).replace(day=1)


def _n(v: int) -> str:
    return f"{v:,}"


def _day(d: date) -> str:
    return f"{d.day} {calendar.month_name[d.month]} {d.year}"


async def build(pool: AsyncConnectionPool, s: Settings, month: date) -> dict | None:
    """Assunto e texto (em inglês) do relatório do mês. None se o mês não tem nenhum dia contado."""
    end = (month + timedelta(days=32)).replace(day=1)
    async with pool.connection() as conn:
        cur = await conn.execute(
            "SELECT coalesce(sum(pageviews), 0), coalesce(sum(visits), 0), count(*), min(day) "
            "FROM site_traffic WHERE day >= %s AND day < %s", (month, end))
        pageviews, visits, days, first = await cur.fetchone()
        if not days:
            return None
        cur = await conn.execute(
            "SELECT day, pageviews FROM site_traffic WHERE day >= %s AND day < %s ORDER BY pageviews DESC, day LIMIT 1",
            (month, end))
        busiest = await cur.fetchone()
        cur = await conn.execute("SELECT uniques FROM site_traffic_monthly WHERE month = %s", (month,))
        row = await cur.fetchone()
        uniques = row[0] if row else 0
        cur = await conn.execute("SELECT value FROM app_settings WHERE key = 'public_name'")
        row = await cur.fetchone()
    owner = s.report_name or (row[0] if row and isinstance(row[0], str) else "") or "Seismo"
    site = f"https://{s.site_address}" if s.site_address else "Seismo"
    host = s.site_address or "Seismo"
    label = f"{calendar.month_name[month.month]} {month.year}"
    month_days = calendar.monthrange(month.year, month.month)[1]
    # dias cobertos: do primeiro dia contado até o fim do mês (ou até hoje, no mês corrente),
    # incluindo dias sem nenhuma visita; as médias usam esses dias
    today = datetime.now(timezone.utc).date()
    covered = max(1, (min(end, today + timedelta(days=1)) - first).days)

    lines = [
        "Hello CipSoft Fansite Team,",
        "",
        f"here are the traffic statistics of Seismo ({site}) for {label}:",
        "",
        f"- Page views: {_n(pageviews)}",
        f"- Visits: {_n(visits)}",
    ]
    if uniques:
        lines.append(f"- Unique visitors: {_n(uniques)}")
    lines += [
        f"- Average per day: {_n(round(pageviews / covered))} page views, {_n(round(visits / covered))} visits",
        f"- Busiest day: {_day(busiest[0])} ({_n(busiest[1])} page views)",
        "",
    ]
    if first > month:
        lines += [f"Counting started on {_day(first)}, so these numbers cover {covered} of the month's {month_days} days.",
                  ""]
    lines += [
        "The numbers are counted by Seismo itself, without cookies or personal data. A visit is the first page",
        "opened in a browser tab, and robots are not counted.",
        "",
        "Best regards,",
        owner,
        f"Seismo - {site}",
    ]
    return {"month": month.isoformat()[:7], "subject": f"Seismo ({host}) - traffic statistics for {label}",
            "text": "\n".join(lines)}


def _send_sync(s: Settings, to: list[str], subject: str, text: str) -> None:
    password = PASSWORD_FILE.read_text().strip() if PASSWORD_FILE.exists() else ""
    if not s.smtp_user:
        raise RuntimeError("e-mail de envio (smtp_user) não configurado no /admin")
    if not password:
        raise RuntimeError("senha do e-mail não gravada no servidor (seismo.sh smtp-password)")
    msg = EmailMessage()
    msg["From"] = formataddr(("Seismo", s.smtp_user))
    msg["To"] = ", ".join(to)
    msg["Subject"] = subject
    msg["Date"] = formatdate(localtime=False)
    msg["Message-ID"] = make_msgid(domain=s.smtp_user.split("@")[-1])
    msg.set_content(text)
    ctx = ssl.create_default_context()
    if s.smtp_port == 465:
        with smtplib.SMTP_SSL(s.smtp_host, s.smtp_port, context=ctx, timeout=30) as smtp:
            smtp.login(s.smtp_user, password)
            smtp.send_message(msg)
    else:
        with smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=30) as smtp:
            smtp.starttls(context=ctx)
            smtp.login(s.smtp_user, password)
            smtp.send_message(msg)


async def send(s: Settings, to: list[str], subject: str, text: str) -> None:
    await asyncio.to_thread(_send_sync, s, to, subject, text)


async def tick(pool: AsyncConnectionPool, redis: Redis, s: Settings, enabled: bool) -> bool:
    """Chamado pelas coletas diárias: atualiza a prévia, faz o envio de teste pedido no /admin e, se ligado,
    envia o relatório do mês anterior a partir do dia configurado. Devolve True se enviou algo."""
    today = datetime.now(timezone.utc).date()
    month = previous_month(today)
    test = await redis.getdel(TEST_KEY)
    if test or not await redis.exists(PREVIEW_KEY):
        report = await build(pool, s, month)
        if report is None:  # mês anterior sem contagem: mostra a prévia do mês atual
            report = await build(pool, s, today.replace(day=1))
        await redis.set(PREVIEW_KEY, json.dumps(report or {}), ex=600)

    if test:
        result = {"at": datetime.now(timezone.utc).isoformat(), "to": s.smtp_user, "ok": False, "error": None}
        try:
            if not report:
                raise RuntimeError("ainda não há nenhum dia contado")
            await send(s, [s.smtp_user], "[test] " + report["subject"], report["text"])
            result["ok"] = True
            log.info("relatório de teste enviado para %s", s.smtp_user)
        except Exception as exc:  # noqa: BLE001
            result["error"] = str(exc)[:300]
            log.warning("relatório de teste falhou: %s", exc)
        await redis.set(TEST_RESULT_KEY, json.dumps(result), ex=7 * 86400)
        return True

    if not enabled or today.day < s.report_day or await redis.get(WAIT_KEY):
        return False
    real = await build(pool, s, month)
    if real is None:
        return False
    async with pool.connection() as conn:
        cur = await conn.execute("SELECT sent_at, attempts FROM traffic_reports WHERE month = %s", (month,))
        row = await cur.fetchone()
    if row and (row[0] is not None or row[1] >= MAX_ATTEMPTS):
        return False
    to = [s.report_to] + ([s.report_cc] if s.report_cc else [])
    try:
        await send(s, to, real["subject"], real["text"])
    except Exception as exc:  # noqa: BLE001
        log.warning("relatório de %s não foi enviado: %s", real["month"], exc)
        async with pool.connection() as conn:
            await conn.execute(
                "INSERT INTO traffic_reports (month, attempts, error) VALUES (%s, 1, %s) "
                "ON CONFLICT (month) DO UPDATE SET attempts = traffic_reports.attempts + 1, error = EXCLUDED.error",
                (month, str(exc)[:300]))
        await redis.set(WAIT_KEY, "1", ex=3600)  # tenta de novo em 1 hora, até MAX_ATTEMPTS vezes
        return False
    async with pool.connection() as conn:
        await conn.execute(
            "INSERT INTO traffic_reports (month, sent_at, recipients, attempts) VALUES (%s, now(), %s, 1) "
            "ON CONFLICT (month) DO UPDATE SET sent_at = now(), recipients = EXCLUDED.recipients, "
            "attempts = traffic_reports.attempts + 1, error = NULL",
            (month, ", ".join(to)))
    log.info("relatório de %s enviado para %s", real["month"], ", ".join(to))
    return True
