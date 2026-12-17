#!/usr/bin/env bash
# Cópia de segurança fora do servidor: restic (incremental e criptografado) num remoto do rclone (ex.: OneDrive).
# Leva tudo o que só existe no servidor: o banco, o .env, a senha do Postgres, os logins do Caddy, o Redis e os
# serviços do systemd. Código e imagens já estão no GitHub. Chamado no fim do backup.sh; sem configuração, não faz nada.
#
# Configuração (fora do git, só no servidor), em $BACKUP_OFFSITE_DIR (padrão /opt/seismo-backup, permissão 700):
#   rclone.conf   remoto do rclone (criado com o token de "rclone authorize")
#   restic.pass   senha do repositório restic. Guarde uma cópia fora do servidor: sem ela não há restauração.
# BACKUP_OFFSITE_REPO no .env muda o destino (padrão rclone:onedrive:seismo-backup).
set -euo pipefail
cd "$(dirname "$0")/../.."
set -a; . ./.env; set +a
OFF=${BACKUP_OFFSITE_DIR:-/opt/seismo-backup}
if [ ! -f "$OFF/rclone.conf" ] || [ ! -f "$OFF/restic.pass" ]; then
  echo "backup externo: não configurado em $OFF; pulando"
  exit 0
fi
export RCLONE_CONFIG="$OFF/rclone.conf" RESTIC_PASSWORD_FILE="$OFF/restic.pass"
export RESTIC_REPOSITORY=${BACKUP_OFFSITE_REPO:-rclone:onedrive:seismo-backup}
export RESTIC_CACHE_DIR="$OFF/cache"
HOST=seismo

# 1) banco: dump sem compressão (o restic compacta e só envia o que mudou desde ontem)
docker compose exec -T postgres pg_dump -U seismo -d seismo -Fc -Z 0 \
  | restic backup --host "$HOST" --tag db --stdin --stdin-filename seismo-db.dump

# 2) configuração do servidor
STAGE="$OFF/stage"   # caminho fixo: o restic compara com o backup anterior pelo caminho
rm -rf "$STAGE"
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE/seismo/infra/caddy" "$STAGE/seismo/secrets" "$STAGE/systemd"
cp .env "$STAGE/seismo/.env"
cp secrets/postgres_password "$STAGE/seismo/secrets/"
cp infra/caddy/*.caddy "$STAGE/seismo/infra/caddy/" 2>/dev/null || true
cp /etc/systemd/system/seismo-*.service /etc/systemd/system/seismo-*.timer /etc/systemd/system/egress-cap.service \
  "$STAGE/systemd/" 2>/dev/null || true
git rev-parse HEAD > "$STAGE/seismo/COMMIT"
docker compose exec -T redis sh -c 'redis-cli --rdb /tmp/offsite.rdb >/dev/null && cat /tmp/offsite.rdb && rm -f /tmp/offsite.rdb' \
  > "$STAGE/redis-dump.rdb"
cp infra/scripts/RESTORE-OFFSITE.txt "$STAGE/RESTORE.txt"
restic backup --host "$HOST" --tag files "$STAGE"

# 3) retenção: 7 dias, 4 semanas, 12 meses
restic forget --host "$HOST" --group-by host,tags --keep-daily 7 --keep-weekly 4 --keep-monthly 12 --prune
echo "backup externo: ok ($RESTIC_REPOSITORY)"
