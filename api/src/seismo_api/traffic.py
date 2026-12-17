"""Contagem de tráfego do site, para o relatório mensal que o programa de fansites da CipSoft pede.

Guarda só totais por dia (UTC): páginas vistas, visitas (primeira página de uma aba) e visitantes únicos, e o total
de visitantes únicos do mês. Nada por visitante: o site manda dois códigos embaralhados do endereço (um diário, um
mensal). O diário limita abusos por hora; os dois entram num HyperLogLog do Redis, que só estima quantos códigos
diferentes passaram e não guarda os códigos.
As rotas ficam sob /v1/admin, que o proxy não expõe: só o servidor do site chega aqui.
"""

import json
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field

from . import main as m

router = APIRouter()

HITS_PER_HOUR = 600  # por endereço; acima disso o envio é ignorado


class HitIn(BaseModel):
    client: str = Field(min_length=8, max_length=128)  # hash diário do endereço, nunca o IP
    monthly: str | None = Field(default=None, min_length=8, max_length=128)  # hash mensal, só para os únicos do mês
    visit: bool = False


@router.post("/v1/admin/traffic/hit")
async def hit(body: HitIn, response: Response):
    response.headers["Cache-Control"] = "no-store"
    await m.require("traffic_count")
    key = f"seismo:hits:{body.client}"
    n = await m.app.state.redis.incr(key)
    if n == 1:
        await m.app.state.redis.expire(key, 3600)
    if n > HITS_PER_HOUR:
        raise HTTPException(429, "muitas páginas por hora")
    await m.query(
        "INSERT INTO site_traffic (day, pageviews, visits) VALUES ((now() AT TIME ZONE 'utc')::date, 1, %s) "
        "ON CONFLICT (day) DO UPDATE SET pageviews = site_traffic.pageviews + 1, "
        "visits = site_traffic.visits + EXCLUDED.visits",
        1 if body.visit else 0,
    )
    if (await m.flags()).get("traffic_uniques", True):
        await count_uniques(body.client, body.monthly)
    return {"ok": True}


async def count_uniques(daily: str, monthly: str | None) -> None:
    """Atualiza os visitantes únicos do dia e do mês. Só grava quando o total muda (primeira página do visitante)."""
    r = m.app.state.redis
    now = datetime.now(timezone.utc)
    day, month = now.date(), now.date().replace(day=1)
    dkey, mkey = f"seismo:uv:d:{day.isoformat()}", f"seismo:uv:m:{month.isoformat()[:7]}"
    pipe = r.pipeline(transaction=False)
    pipe.pfadd(dkey, daily)
    pipe.expire(dkey, 3 * 86400)
    pipe.pfadd(mkey, monthly or daily)
    pipe.expire(mkey, 40 * 86400)
    new_day, _, new_month, _ = await pipe.execute()
    if new_day:
        await m.query("UPDATE site_traffic SET uniques = %s WHERE day = %s", await r.pfcount(dkey), day)
    if new_month:
        await m.query(
            "INSERT INTO site_traffic_monthly (month, uniques) VALUES (%s, %s) "
            "ON CONFLICT (month) DO UPDATE SET uniques = EXCLUDED.uniques",
            month, await r.pfcount(mkey),
        )


@router.get("/v1/admin/traffic")
async def traffic(response: Response):
    response.headers["Cache-Control"] = "no-store"
    months = await m.query(
        "SELECT to_char(t.month, 'YYYY-MM') AS month, t.pageviews, t.visits, t.days, "
        "coalesce(u.uniques, 0) AS uniques, r.sent_at, r.recipients, r.attempts, r.error "
        "FROM (SELECT date_trunc('month', day)::date AS month, sum(pageviews)::int AS pageviews, "
        "      sum(visits)::int AS visits, count(*)::int AS days FROM site_traffic GROUP BY 1) t "
        "LEFT JOIN site_traffic_monthly u ON u.month = t.month "
        "LEFT JOIN traffic_reports r ON r.month = t.month "
        "ORDER BY t.month DESC LIMIT 13"
    )
    days = await m.query(
        "SELECT day, pageviews, visits, uniques FROM site_traffic WHERE day > (now() AT TIME ZONE 'utc')::date - 31 "
        "ORDER BY day DESC"
    )
    r = m.app.state.redis
    preview, test = await r.mget("seismo:report:preview", "seismo:report:test_result")
    return {"months": months, "days": days,
            "preview": json.loads(preview) if preview else None,
            "test_result": json.loads(test) if test else None,
            "test_pending": bool(await r.exists("seismo:report:test"))}


@router.post("/v1/admin/traffic/report/test")
async def report_test(response: Response):
    """Pede ao coletor um envio de teste do relatório para o próprio e-mail de envio (em até 1 minuto)."""
    response.headers["Cache-Control"] = "no-store"
    await m.app.state.redis.set("seismo:report:test", "1", ex=3600)
    return {"ok": True}
