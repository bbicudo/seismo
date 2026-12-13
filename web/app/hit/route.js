import { createHash } from "node:crypto";

// Recebe o aviso de página vista que o navegador manda (sendBeacon) e repassa só os totais para a API.
// O endereço vira um hash diário, usado só para limitar abusos por hora; nada é gravado por visitante.
export const dynamic = "force-dynamic";

const API = process.env.API_INTERNAL_URL || "http://api:8000";
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|curl|wget|python|httpx/i;

export async function POST(req) {
  const ua = req.headers.get("user-agent") || "";
  if (!ua || BOT.test(ua)) return new Response(null, { status: 204 });
  let visit = false;
  try {
    visit = JSON.parse((await req.text()) || "{}").v === 1;
  } catch {}
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("x-real-ip") || "desconhecido";
  const client = createHash("sha256").update(`${ip}|${new Date().toISOString().slice(0, 10)}`).digest("hex").slice(0, 32);
  try {
    await fetch(`${API}/v1/admin/traffic/hit`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ client, visit }),
      cache: "no-store",
    });
  } catch {}
  return new Response(null, { status: 204 });
}
