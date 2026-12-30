#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Ativacao Rapida do WhatsApp Automatico (Evolution API v2.4.0-rc2)
# Endocrino Vet — Andreza Moreira (isolado do biopet)
#
# Uso na VPS:
#   bash /opt/endocrino-andreza/deploy/scripts/setup-whatsapp-evolution.sh
#
# Voce so precisa informar a EVOLUTION_API_KEY (e escolher a instancia se
# houver mais de uma). O resto (URL, WHATSAPP_CRON_SECRET, .env.vps, migration,
# rebuild, healthcheck, crontab e smoke test) e feito automaticamente.
# ==============================================================================

PROJECT_DIR="${PROJECT_DIR:-/opt/endocrino-andreza}"
ENV_FILE="${PROJECT_DIR}/.env.vps"
CRON_SCRIPT="${PROJECT_DIR}/deploy/scripts/whatsapp-cron.sh"
CRON_LOG="/var/log/endocrino-whatsapp-cron.log"
DEFAULT_EVOLUTION_URL="https://evolution.biopetvet.com"

log() {
  printf '\n[setup-wa] %s\n' "$1"
}

warn() {
  printf '[setup-wa] AVISO: %s\n' "$1" >&2
}

die() {
  printf '[setup-wa] ERRO: %s\n' "$1" >&2
  exit 1
}

# Le uma variavel do arquivo .env.vps sem executar source (seguro p/ caracteres especiais)
read_env_var() {
  local key="$1"
  local file="$2"
  local line=""
  while IFS= read -r raw || [[ -n "$raw" ]]; do
    raw="${raw%$'\r'}"
    case "$raw" in
      "${key}="*) line="${raw#"${key}="}" ;;
    esac
  done < "$file"
  # Remove aspas simples ou duplas externas se presentes
  if [[ "$line" == \"*\" && "$line" == *\" ]]; then
    line="${line#\"}"
    line="${line%\"}"
  elif [[ "$line" == \'*\' && "$line" == *\' ]]; then
    line="${line#\'}"
    line="${line%\'}"
  fi
  printf '%s' "$line"
}

# Upsert atomico e pure-Bash (sem sed — imune a /, &, $, \, etc. na API key)
upsert_env_var() {
  local key="$1"
  local value="$2"
  local file="$3"
  local tmp
  local found=0
  tmp="$(mktemp "${file}.tmp.XXXXXX")"

  while IFS= read -r raw || [[ -n "$raw" ]]; do
    raw="${raw%$'\r'}"
    if [[ "$raw" == "${key}="* ]]; then
      printf '%s=%s\n' "$key" "$value" >> "$tmp"
      found=1
    else
      printf '%s\n' "$raw" >> "$tmp"
    fi
  done < "$file"

  if [[ "$found" -eq 0 ]]; then
    printf '%s=%s\n' "$key" "$value" >> "$tmp"
  fi

  chmod 600 "$tmp"
  mv "$tmp" "$file"
}

# Pre-validacoes
[[ -d "$PROJECT_DIR" ]] || die "Diretorio do projeto nao encontrado: ${PROJECT_DIR}"
[[ -f "$ENV_FILE" ]] || die "Arquivo ${ENV_FILE} nao encontrado."
[[ -f "${PROJECT_DIR}/docker-compose.vps.yml" ]] || die "docker-compose.vps.yml nao encontrado em ${PROJECT_DIR}."

for cmd in curl openssl docker crontab; do
  command -v "$cmd" >/dev/null 2>&1 || die "Comando obrigatorio ausente: ${cmd}"
done

# 1. URL base da Evolution API (padrao: https://evolution.biopetvet.com)
EXISTING_URL="$(read_env_var "EVOLUTION_API_BASE_URL" "$ENV_FILE")"
EVOLUTION_URL="${EVOLUTION_API_BASE_URL:-${EXISTING_URL:-$DEFAULT_EVOLUTION_URL}}"
EVOLUTION_URL="${EVOLUTION_URL%/}"
log "Evolution API URL: ${EVOLUTION_URL}"

# 2. API Key (sempre silenciosa quando digitada)
EXISTING_KEY="$(read_env_var "EVOLUTION_API_KEY" "$ENV_FILE")"
API_KEY="${EVOLUTION_API_KEY:-}"
if [[ -z "$API_KEY" ]]; then
  if [[ -n "$EXISTING_KEY" ]]; then
    read -rsp "Cole a EVOLUTION_API_KEY (Enter para manter a ja salva no .env.vps): " API_KEY
    printf '\n'
    if [[ -z "$API_KEY" ]]; then
      API_KEY="$EXISTING_KEY"
    fi
  else
    read -rsp "Cole a EVOLUTION_API_KEY: " API_KEY
    printf '\n'
  fi
fi
API_KEY="${API_KEY%$'\r'}"
[[ -n "$API_KEY" ]] || die "EVOLUTION_API_KEY e obrigatoria."

# 3. Descoberta e escolha da instancia dedicada da Andreza
EXISTING_INSTANCE="$(read_env_var "EVOLUTION_INSTANCE_NAME" "$ENV_FILE")"
INSTANCE_NAME="${EVOLUTION_INSTANCE_NAME:-}"

if [[ -z "$INSTANCE_NAME" ]]; then
  log "Buscando instancias disponiveis em ${EVOLUTION_URL}..."
  FETCH_BODY="$(mktemp)"
  FETCH_CODE="$(curl -sS -o "$FETCH_BODY" -w "%{http_code}" --max-time 12 \
    -H "apikey: ${API_KEY}" \
    -H "Accept: application/json" \
    "${EVOLUTION_URL}/instance/fetchInstances" || echo "000")"

  INSTANCE_LINES=()
  if [[ "$FETCH_CODE" =~ ^2[0-9][0-9]$ ]] && command -v python3 >/dev/null 2>&1; then
    while IFS= read -r line; do
      [[ -n "$line" ]] && INSTANCE_LINES+=("$line")
    done < <(python3 - "$FETCH_BODY" <<'PY'
import json, sys
try:
    with open(sys.argv[1], "r", encoding="utf-8") as fh:
        data = json.load(fh)
except Exception:
    sys.exit(0)
items = data if isinstance(data, list) else [data]
for item in items:
    if not isinstance(item, dict):
        continue
    inst = item.get("instance") if isinstance(item.get("instance"), dict) else item
    name = inst.get("name") or inst.get("instanceName") or ""
    state = inst.get("connectionStatus") or inst.get("state") or item.get("state") or "desconhecido"
    if isinstance(name, str) and name.strip():
        print(f"{name.strip()}\t{str(state).strip()}")
PY
    )
  fi
  rm -f "$FETCH_BODY"

  if [[ "${#INSTANCE_LINES[@]}" -gt 0 ]]; then
    printf '\nInstancias encontradas:\n'
    idx=1
    DEFAULT_CHOICE=""
    for entry in "${INSTANCE_LINES[@]}"; do
      i_name="${entry%%$'\t'*}"
      i_state="${entry#*$'\t'}"
      printf '  %d) %s (%s)\n' "$idx" "$i_name" "$i_state"
      if [[ -n "$EXISTING_INSTANCE" && "$i_name" == "$EXISTING_INSTANCE" ]]; then
        DEFAULT_CHOICE="$idx"
      fi
      idx=$((idx + 1))
    done

    if [[ -z "$DEFAULT_CHOICE" && "${#INSTANCE_LINES[@]}" -eq 1 ]]; then
      DEFAULT_CHOICE="1"
    fi

    if [[ -n "$DEFAULT_CHOICE" ]]; then
      read -rp "Escolha o numero da instancia da Andreza (Enter = ${DEFAULT_CHOICE}): " PICK
      PICK="${PICK:-$DEFAULT_CHOICE}"
    else
      read -rp "Escolha o numero da instancia da Andreza (ou digite o nome): " PICK
    fi

    if [[ "$PICK" =~ ^[0-9]+$ ]] && (( PICK >= 1 && PICK <= ${#INSTANCE_LINES[@]} )); then
      chosen="${INSTANCE_LINES[$((PICK - 1))]}"
      INSTANCE_NAME="${chosen%%$'\t'*}"
    else
      INSTANCE_NAME="$PICK"
    fi
  else
    if [[ "$FETCH_CODE" == "401" || "$FETCH_CODE" == "403" ]]; then
      warn "A API Key pode ter escopo restrito a uma unica instancia (HTTP ${FETCH_CODE} em fetchInstances)."
    else
      warn "Nao foi possivel listar instancias automaticamente (HTTP ${FETCH_CODE})."
    fi
    if [[ -n "$EXISTING_INSTANCE" ]]; then
      read -rp "Digite o nome da instancia da Andreza (Enter = ${EXISTING_INSTANCE}): " INSTANCE_NAME
      INSTANCE_NAME="${INSTANCE_NAME:-$EXISTING_INSTANCE}"
    else
      read -rp "Digite o nome da instancia da Andreza: " INSTANCE_NAME
    fi
  fi
fi
INSTANCE_NAME="${INSTANCE_NAME%$'\r'}"
[[ -n "$INSTANCE_NAME" ]] || die "EVOLUTION_INSTANCE_NAME e obrigatorio."

# 4. Validacao direta da conexao da instancia na Evolution API v2.4.0-rc2
ENCODED_INSTANCE="$INSTANCE_NAME"
if command -v python3 >/dev/null 2>&1; then
  ENCODED_INSTANCE="$(python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$INSTANCE_NAME")"
fi

log "Validando instancia '${INSTANCE_NAME}'..."
STATE_BODY="$(mktemp)"
STATE_CODE="$(curl -sS -o "$STATE_BODY" -w "%{http_code}" --max-time 12 \
  -H "apikey: ${API_KEY}" \
  -H "Accept: application/json" \
  "${EVOLUTION_URL}/instance/connectionState/${ENCODED_INSTANCE}" || echo "000")"

CONN_STATE="desconhecido"
if [[ "$STATE_CODE" =~ ^2[0-9][0-9]$ ]] && command -v python3 >/dev/null 2>&1; then
  CONN_STATE="$(python3 - "$STATE_BODY" <<'PY'
import json, sys
try:
    with open(sys.argv[1], "r", encoding="utf-8") as fh:
        data = json.load(fh)
    inst = data.get("instance") if isinstance(data.get("instance"), dict) else data
    print(str(inst.get("state") or data.get("state") or "desconhecido"))
except Exception:
    print("desconhecido")
PY
  )"
  printf '[setup-wa] Instancia validada! Estado atual: %s\n' "$CONN_STATE"
else
  warn "Falha ao validar connectionState (HTTP ${STATE_CODE}). Verifique URL, API Key e nome da instancia."
  rm -f "$STATE_BODY"
  read -rp "Deseja continuar mesmo assim? (s/N): " CONTINUE_ANYWAY
  case "${CONTINUE_ANYWAY,,}" in
    s|sim|y|yes) ;;
    *) die "Cancelado pelo usuario antes de alterar o .env.vps." ;;
  esac
fi
rm -f "$STATE_BODY"

# 5. Gera WHATSAPP_CRON_SECRET automaticamente se ainda nao existir
CRON_SECRET="$(read_env_var "WHATSAPP_CRON_SECRET" "$ENV_FILE")"
if [[ -z "$CRON_SECRET" ]]; then
  CRON_SECRET="$(openssl rand -hex 32)"
  log "WHATSAPP_CRON_SECRET gerado automaticamente."
else
  log "Mantendo WHATSAPP_CRON_SECRET ja existente."
fi

# 6. Atualiza .env.vps com seguranca (chmod 600)
log "Atualizando ${ENV_FILE} (sem exibir segredos)..."
upsert_env_var "EVOLUTION_API_BASE_URL" "$EVOLUTION_URL" "$ENV_FILE"
upsert_env_var "EVOLUTION_API_KEY" "$API_KEY" "$ENV_FILE"
upsert_env_var "EVOLUTION_INSTANCE_NAME" "$INSTANCE_NAME" "$ENV_FILE"
upsert_env_var "WHATSAPP_CRON_SECRET" "$CRON_SECRET" "$ENV_FILE"
chmod 600 "$ENV_FILE"

# 7. Garante LF e permissao executavel no script de cron
if [[ -f "$CRON_SCRIPT" ]]; then
  CRON_TMP="$(mktemp)"
  tr -d '\r' < "$CRON_SCRIPT" > "$CRON_TMP"
  mv "$CRON_TMP" "$CRON_SCRIPT"
  chmod +x "$CRON_SCRIPT"
else
  die "Script de cron nao encontrado: ${CRON_SCRIPT}"
fi

# 8. Reconstroi migrator, aplica migrations e reconstroi apenas o endocrino-app
cd "$PROJECT_DIR"
log "Reconstruindo imagem do migrator (para incluir novas migrations)..."
docker compose -f docker-compose.vps.yml --env-file .env.vps build endocrino-migrator

log "Aplicando migrations no PostgreSQL exclusivo (endocrino-postgres)..."
docker compose -f docker-compose.vps.yml --env-file .env.vps run --rm endocrino-migrator npm run db:migrate

log "Reconstruindo e reiniciando endocrino-app..."
docker compose -f docker-compose.vps.yml --env-file .env.vps up -d --build endocrino-app

# 9. Aguarda healthcheck local
log "Aguardando http://127.0.0.1:3010/api/health responder..."
HEALTH_OK=0
for attempt in $(seq 1 45); do
  if curl -fsS --max-time 3 "http://127.0.0.1:3010/api/health" >/dev/null 2>&1; then
    HEALTH_OK=1
    break
  fi
  sleep 1
done

if [[ "$HEALTH_OK" -ne 1 ]]; then
  die "endocrino-app nao respondeu saudavel em 45s. Verifique: docker logs endocrino-app"
fi
printf '[setup-wa] Healthcheck OK!\n'

# 10. Configura crontab de forma idempotente (a cada 15 min, 08h-20h)
CRON_LINE="*/15 8-20 * * * ${CRON_SCRIPT} >> ${CRON_LOG} 2>&1"
EXISTING_CRONTAB="$(crontab -l 2>/dev/null || true)"
if printf '%s\n' "$EXISTING_CRONTAB" | grep -Fq "whatsapp-cron.sh"; then
  log "Crontab para whatsapp-cron.sh ja estava configurado (mantido)."
else
  log "Instalando agendamento no crontab (*/15 8-20 * * *)..."
  {
    if [[ -n "$EXISTING_CRONTAB" ]]; then
      printf '%s\n' "$EXISTING_CRONTAB"
    fi
    printf '%s\n' "$CRON_LINE"
  } | crontab -
fi

# 11. Smoke test local do endpoint /api/whatsapp/cron
log "Executando smoke test local (${CRON_SCRIPT})..."
if SMOKE_OUT="$("$CRON_SCRIPT" 2>&1)"; then
  printf '[setup-wa] Smoke test OK: %s\n' "$SMOKE_OUT"
else
  warn "Smoke test retornou erro: ${SMOKE_OUT}"
fi

cat <<EOF

====================================================================
  WhatsApp Automatico (Evolution API) configurado com sucesso!
====================================================================
  URL:       ${EVOLUTION_URL}
  Instancia: ${INSTANCE_NAME} (estado: ${CONN_STATE})
  Crontab:   a cada 15 min (08h-20h) -> ${CRON_LOG}

  Proximo passo:
    Abra /config no sistema para confirmar o status ao vivo
    (ou gerar o QR Code se ainda nao estiver 'open') e fazer
    um envio de teste para o seu numero.
====================================================================
EOF
