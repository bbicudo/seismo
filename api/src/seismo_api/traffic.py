"""Contagem de tráfego do site, para o relatório mensal que o programa de fansites da CipSoft pede.

Guarda só dois totais por dia (UTC): páginas vistas e visitas (primeira página de uma aba). Nada por visitante:
o site manda um hash diário do endereço só para limitar abusos por hora no Redis, e ele não é gravado.
As rotas ficam sob /v1/admin, que o proxy não expõe: só o servidor do site chega aqui.
"""

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field

from . import main as m

router = APIRouter()

HITS_PER_HOUR = 600  # por endereço; acima disso o envio é ignorado


class HitIn(BaseModel):
    client: str = Field(min_length=8, max_length=128)  # hash diário do endereço, nunca o IP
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
    return {"ok": True}


@router.get("/v1/admin/traffic")
async def traffic(response: Response):
    response.headers["Cache-Control"] = "no-store"
    months = await m.query(
        "SELECT to_char(date_trunc('month', day), 'YYYY-MM') AS month, sum(pageviews)::int AS pageviews, "
        "sum(visits)::int AS visits, count(*)::int AS days FROM site_traffic "
        "GROUP BY 1 ORDER BY 1 DESC LIMIT 13"
    )
    days = await m.query(
        "SELECT day, pageviews, visits FROM site_traffic WHERE day > (now() AT TIME ZONE 'utc')::date - 31 "
        "ORDER BY day DESC"
    )
    return {"months": months, "days": days}
