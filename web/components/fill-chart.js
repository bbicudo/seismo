"use client";

// Gráfico de linha que ocupa toda a altura do card (home, ao lado da tabela de mortes).
// Só a área desenhada estica (preserveAspectRatio="none", linhas sem engrossar); textos e marcadores são HTML
// e mantêm o tamanho normal. Ao passar o mouse ou tocar, uma linha vertical e uma etiqueta mostram o valor
// (no toque, a etiqueta fica até o próximo toque, porque o dedo "sai" do gráfico assim que solta).

import { useRef, useState } from "react";

const NUM = { pt: "pt-BR", en: "en-GB" };
const ZONE = { pt: "America/Sao_Paulo", en: "Europe/Berlin" };

function niceMax(v) {
  if (v <= 0) return 10;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

// horas cheias (00:00 e 12:00 no fuso de quem lê) dentro do intervalo
function roundTicks(t0, t1, zone) {
  const hour = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: zone });
  const out = [];
  for (let t = Math.ceil(t0 / 3.6e6) * 3.6e6; t <= t1; t += 3.6e6) {
    const h = Number(hour.format(new Date(t)));
    if (h === 0 || h === 12) out.push({ t, midnight: h === 0 });
  }
  return out;
}

// server save: 10:00 em Berlim; os minutos ao redor caem quase a zero porque todos os mundos fecham
const berlin = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Berlin" });
function nearServerSave(t) {
  const [h, m] = berlin.format(new Date(t)).split(":").map(Number);
  const min = h * 60 + m;
  return min >= 9 * 60 + 50 && min <= 10 * 60 + 20;
}

export default function FillChart({ points, locale = "pt", label, nowLabel = "agora", ssLabel = "server save" }) {
  const ref = useRef(null);
  const [hover, setHover] = useState(null);
  const ts = points.map((p) => new Date(p.t).getTime());
  const t0 = ts[0], t1 = ts[ts.length - 1];
  const vmax = niceMax(Math.max(...points.map((p) => p.v)));
  const X = (t) => ((t - t0) / (t1 - t0 || 1)) * 1000;
  const Y = (v) => (1 - v / vmax) * 100;
  const line = points.map((p, i) => `${i ? "L" : "M"}${X(ts[i]).toFixed(1)},${Y(p.v).toFixed(2)}`).join("");
  const area = `${line}L1000,100L0,100Z`;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * vmax);
  const zone = ZONE[locale] || ZONE.pt;
  const nf = new Intl.NumberFormat(NUM[locale]);
  const fDay = new Intl.DateTimeFormat(NUM[locale], { weekday: "short", day: "2-digit", timeZone: zone });
  const fHour = new Intl.DateTimeFormat(NUM[locale], { hour: "2-digit", minute: "2-digit", timeZone: zone });
  const fTip = new Intl.DateTimeFormat(NUM[locale], { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: zone });
  const ticks = roundTicks(t0, t1, zone);
  const last = points.length - 1;

  function move(e) {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const f = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    const t = t0 + f * (t1 - t0);
    let i = 0;
    while (i < last && ts[i + 1] <= t) i++;
    if (i < last && t - ts[i] > ts[i + 1] - t) i++;
    setHover(i);
  }

  const h = hover != null ? { x: X(ts[hover]) / 10, y: Y(points[hover].v), p: points[hover], t: ts[hover] } : null;
  return (
    <div className="chart fill" role="img" aria-label={label}>
      <div className="plot" ref={ref} onPointerMove={move} onPointerDown={move} onPointerLeave={(e) => e.pointerType === "mouse" && setHover(null)}>
        {yTicks.map((v) => <span key={v} className="yt" style={{ top: `${Y(v)}%` }}>{nf.format(Math.round(v))}</span>)}
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
          {yTicks.map((v) => <line key={v} className="gridline" x1={0} x2={1000} y1={Y(v)} y2={Y(v)} vectorEffect="non-scaling-stroke" />)}
          {ticks.filter((k) => k.midnight).map((k) => (
            <line key={k.t} className="dayline" x1={X(k.t)} x2={X(k.t)} y1={0} y2={100} vectorEffect="non-scaling-stroke" />
          ))}
          <path className="area" d={area} />
          <path className="series" d={line} vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="dot now" style={{ left: "100%", top: `${Y(points[last].v)}%` }} title={`${nowLabel}: ${nf.format(points[last].v)}`} />
        {h && (
          <>
            <span className="cross" style={{ left: `${h.x}%` }} />
            <span className="dot" style={{ left: `${h.x}%`, top: `${h.y}%` }} />
            <span className={`tip${h.x > 60 ? " left" : ""}`} style={{ left: `${h.x}%` }}>
              <b>{nf.format(h.p.v)}</b> {fTip.format(new Date(h.t))}
              {nearServerSave(h.t) && <em>{ssLabel}</em>}
            </span>
          </>
        )}
      </div>
      <div className="xticks">
        {ticks.map((k) => (
          <span key={k.t} className={`xt${k.midnight ? " day" : ""}${X(k.t) < 60 ? " start" : X(k.t) > 940 ? " end" : ""}`}
                style={{ left: `${X(k.t) / 10}%` }}>
            {k.midnight ? fDay.format(new Date(k.t)) : fHour.format(new Date(k.t))}
          </span>
        ))}
      </div>
    </div>
  );
}
