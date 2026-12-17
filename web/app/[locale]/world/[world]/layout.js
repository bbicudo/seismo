import { notFound } from "next/navigation";
import HelpTip from "../../../../components/help-tip";
import WorldTabs from "../../../../components/world-tabs";
import { api, enc, fmtNum, fmtTime } from "../../../../lib/api";
import { getFlags, on } from "../../../../lib/flags";
import { dict, fmt } from "../../../../lib/i18n";
import { it } from "../../../../lib/insights-i18n";

const SIGNALS = [
  { k: "trend", v: (h) => h.trend_pct, sign: true },
  { k: "retention", v: (h) => h.retention_pct },
  { k: "new", v: (h) => h.new_per_1k },
  { k: "transfers", v: (h) => h.net_transfers_per_1k, sign: true },
];

// Explicação do índice de saúde: valor de cada sinal, posição entre os mundos, peso efetivo e a conta.
function HealthExplain({ h, world, locale, x }) {
  const nf = (v, sign) => new Intl.NumberFormat(locale === "en" ? "en-US" : "pt-BR",
    { maximumFractionDigits: 1, signDisplay: sign ? "exceptZero" : "auto" }).format(v);
  const parts = h.parts || {};
  const weights = h.weights || {};
  const used = SIGNALS.filter((s) => parts[s.k] != null && weights[s.k] > 0);
  const den = used.reduce((a, s) => a + weights[s.k], 0);
  const share = (k) => (den ? Math.round((weights[k] / den) * 100) : 0);
  return (
    <>
      <b className="help-title">{fmt(x.hh_title, { s: h.score })}</b>
      <span className="help-p">{fmt(x.hh_intro, { w: world, d: h.window })}</span>
      <span className="help-rows">
        {SIGNALS.map((s) => {
          const v = s.v(h);
          const in_ = used.includes(s);
          return (
            <span className={`help-row${in_ ? "" : " off"}`} key={s.k}>
              <span className="help-name">{x[`hh_${s.k}`]}</span>
              <span className="help-val">
                {v == null ? x.hh_none : fmt(x[`hh_${s.k}_v`], {
                  v: nf(v, s.sign), d: h.window, i: fmtNum(h.transfers_in, locale), o: fmtNum(h.transfers_out, locale),
                })}
              </span>
              {in_ && (
                <span className="help-nums">
                  {x.hh_pos} <b>{Math.round(parts[s.k])}</b>/100 · {x.hh_weight} <b>{share(s.k)}%</b>
                </span>
              )}
            </span>
          );
        })}
      </span>
      {used.length > 0 && (
        <span className="help-calc">
          {x.hh_calc}: {used.map((s) => `${Math.round(parts[s.k])} × ${share(s.k)}%`).join(" + ")} ≈ <b>{h.score}</b>
        </span>
      )}
      <span className="help-p soft">{x.hh_foot}</span>
    </>
  );
}

// Cabeçalho e abas comuns a todas as páginas de um mundo. Cada aba traz só o seu assunto,
// para nenhuma página ficar longa demais e nenhuma informação aparecer em dois lugares.
export default async function WorldLayout({ children, params }) {
  const { locale, world } = await params;
  const [w, f] = await Promise.all([api(`/v1/worlds/${enc(decodeURIComponent(world))}/summary`), getFlags()]);
  if (!w) notFound();
  const t = dict(locale);
  const x = it(locale);
  const base = `/${locale}/world/${enc(w.name)}`;
  const h = w.health;
  const tabs = [
    { href: base, label: x.tab_overview, match: [""] },
    (on(f, "page_heatmap") || on(f, "page_vocations") || on(f, "page_funnel") || on(f, "page_retention") || on(f, "page_leveling"))
      && { href: `${base}/activity`, label: x.tab_activity, match: ["activity"] },
    on(f, "page_hunts") && { href: `${base}/hunts`, label: x.tab_hunts, match: ["hunts"] },
    on(f, "page_raids") && { href: `${base}/raids`, label: x.tab_raids, match: ["raids"] },
    on(f, "page_guilds") && { href: `${base}/guilds`, label: x.tab_guilds, match: ["guilds", "guild"] },
    on(f, "page_houses") && { href: `${base}/houses`, label: x.tab_houses, match: ["houses", "town", "house"] },
  ].filter(Boolean);
  return (
    <>
      <section className="card world-head">
        <p className="crumbs"><a href={`/${locale}`}>← {t.back_worlds}</a></p>
        <h1>{w.name}</h1>
        <p className="lead">
          {w.location} · {w.pvp_type}{w.battleye_protected ? ` · BattlEye${w.battleye_type ? ` ${w.battleye_type}` : ""}` : ""} · {fmt(x.updated, { t: fmtTime(w.updated_at, locale) })}
        </p>
        <div className="stats">
          <div className="stat"><b>{fmtNum(w.players_online, locale)}</b><span>{t.online_now}</span></div>
          <div className="stat"><b>{fmtNum(w.record?.players_online, locale)}</b><span>{t.record}</span></div>
          {h && on(f, "page_health_index") && (
            <div className="stat">
              {h.score != null
                ? <><b>{h.score}<small>/100</small>{on(f, "ui_health_help") && (
                    <HelpTip label={x.hh_label} close={x.hh_close}>
                      <HealthExplain h={h} world={w.name} locale={locale} x={x} />
                    </HelpTip>
                  )}</b><span>{x.health_score} · {fmt(x.health_rank, { r: h.rank, n: h.total })}</span></>
                : <><b className="soft">{x.health_wait}</b><span>{x.health_score} · {fmt(x.health_wait_days, { d: Math.max(1, Math.ceil(h.days_needed - h.days_collected)) })}</span></>}
            </div>
          )}
        </div>
        <WorldTabs base={base} tabs={tabs} label={x.tabs_label}
                   extra={on(f, "page_wrapped") ? { href: `/${locale}/wrapped/${enc(w.name)}`, label: "Wrapped →" } : null} />
      </section>
      {children}
    </>
  );
}
