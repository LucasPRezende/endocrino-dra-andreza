#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Backup Diário Isolado — Endocrino Vet Andreza Moreira
# Faz backup exclusivo de endocrino-postgres + volume endocrino_uploads.
# Não interage com containers ou volumes do biopet/evolution_api.
# ==============================================================================

PROJECT_DIR="/opt/endocrino-andreza"
ENV_FILE="${PROJECT_DIR}/.env.vps"
BACKUP_DIR="${PROJECT_DIR}/backups"
RETENTION_DAYS=14
STAMP="$(date +%Y%m%d-%H%M%S)"

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "[backup] Arquivo ${ENV_FILE} não encontrado." >&2
  exit 1
fi

set -a
# shellcheck source=/dev/null
source "${ENV_FILE}"
set +a

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

DB_DUMP_FILE="${BACKUP_DIR}/endocrino-db-${STAMP}.sql.gz"
UPLOADS_TAR_FILE="${BACKUP_DIR}/endocrino-uploads-${STAMP}.tar.gz"

echo "[backup] Exportando PostgreSQL exclusivo (endocrino-postgres)..."
docker exec endocrino-postgres \
  pg_dump -U "${POSTGRES_USER:-endocrino_user}" -d "${POSTGRES_DB:-endocrino_db}" --no-owner --no-acl \
  | gzip -9 > "${DB_DUMP_FILE}"
chmod 600 "${DB_DUMP_FILE}"

echo "[backup] Compactando PDFs e laudos privados (endocrino_uploads)..."
docker run --rm \
  -v endocrino_andreza_endocrino_uploads:/source:ro \
  -v "${BACKUP_DIR}:/backup" \
  alpine:3.20 \
  tar -czf "/backup/$(basename "${UPLOADS_TAR_FILE}")" -C /source .
chmod 600 "${UPLOADS_TAR_FILE}"

echo "[backup] Removendo backups locais com mais de ${RETENTION_DAYS} dias..."
find "${BACKUP_DIR}" -type f \( -name 'endocrino-db-*.sql.gz' -o -name 'endocrino-uploads-*.tar.gz' \) -mtime +"${RETENTION_DAYS}" -delete

# Opcional (recomendado para produção): enviar cópia criptografada para Cloudflare R2 (10 GB grátis)
# Após configurar `rclone config` com remote `r2-andreza`:
# rclone copy "${DB_DUMP_FILE}" r2-andreza:endocrino-andreza-backups/db/
# rclone copy "${UPLOADS_TAR_FILE}" r2-andreza:endocrino-andreza-backups/uploads/

echo "[backup] Concluído com sucesso em ${STAMP}."
