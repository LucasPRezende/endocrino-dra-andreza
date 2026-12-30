#!/usr/bin/env bash
set -euo pipefail

ENV_FILE="${ENV_FILE:-/opt/endocrino-andreza/.env.vps}"
APP_URL="${APP_URL:-http://127.0.0.1:3010/api/whatsapp/cron}"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "[$(date -Is)] Arquivo de ambiente nao encontrado: $ENV_FILE" >&2
  exit 1
fi

CRON_SECRET="$(grep -E '^WHATSAPP_CRON_SECRET=' "$ENV_FILE" | tail -n 1 | cut -d '=' -f2- | tr -d '"' | tr -d "'" | tr -d '\r')"

if [[ -z "$CRON_SECRET" ]]; then
  echo "[$(date -Is)] WHATSAPP_CRON_SECRET vazio em $ENV_FILE; ciclo ignorado." >&2
  exit 0
fi

curl -fsS --max-time 120 -X POST \
  -H "Authorization: Bearer ${CRON_SECRET}" \
  -H "Content-Type: application/json" \
  "$APP_URL"
echo ""
