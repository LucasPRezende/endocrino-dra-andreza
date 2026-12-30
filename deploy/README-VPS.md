# Guia de Deploy Isolado na VPS (Hostinger) — Endocrino Vet

Este kit sobe a landing page e o sistema da **M. V. Andreza Moreira (CRMV-RJ Nº 17386)** na mesma VPS (`83.136.219.44`) onde rodam o `biopet` e a `evolution_api`, com **isolamento total e risco zero de conflito**.

---

## 1. Garantias de Isolamento (Zero Impacto no `biopet`)

| Camada | `biopet` existente | `Endocrino Vet` (este kit) |
| :--- | :--- | :--- |
| **Diretório** | `/opt/docker-services` + PM2 | `/opt/endocrino-andreza` |
| **Projeto Compose** | padrão / existente | `name: endocrino_andreza` |
| **Rede Docker** | `docker-services_app_network` | `endocrino_internal` (exclusiva) |
| **PostgreSQL** | container `postgres` | `endocrino-postgres` (sem porta no host) |
| **Porta App** | `127.0.0.1:3000`, `*:3001`, `:8080` | **`127.0.0.1:3010`** (loopback apenas) |
| **Node.js** | `v20` no host (PM2) | **`Node 24`** dentro do container (`Argon2id`) |
| **Recursos** | ~6,4 GB RAM livres na VPS | Capado em `1,25 GB` RAM (`512m` + `768m`) e log rotation (`3x10MB`) |
| **Nginx** | `biopet`, `biopet-dev`, `evolution` | Novo arquivo `/etc/nginx/sites-available/endocrino-andreza` sem `default_server` |

---

## 2. Opções para Testar com a Andreza Agora

### Opção A — Usando seu domínio temporário da Hostinger (mais realista)
Aponte os registros DNS tipo `A` no painel da Hostinger para `83.136.219.44`:
- `@` → `83.136.219.44`
- `www` → `83.136.219.44`
- `app` → `83.136.219.44`

### Opção B — Sem configurar domínio nenhum (`sslip.io` direto na VPS)
O domínio gratuito `sslip.io` aponta automaticamente para o IP da VPS sem mexer em DNS:
- Sistema: `app.83-136-219-44.sslip.io` (ou `endocrino.83-136-219-44.sslip.io`)
- Basta usar esse hostname em `server_name` no Nginx e rodar `certbot --nginx -d app.83-136-219-44.sslip.io`.

> **Trocar depois pelo domínio definitivo `.com.br`:** leva 2 minutos — edita `server_name` no Nginx, executa `nginx -t && systemctl reload nginx` e gera o certificado Certbot do domínio novo. Nenhum dado do banco nem nenhum PDF muda de lugar.

### Opção C — Sem subir nada na VPS ainda (`cloudflared` no seu PC)
Para uma demonstração pontual de 10 minutos direto do `localhost:3000`:
```powershell
cloudflared tunnel --url http://localhost:3000
```
Gera um link HTTPS temporário na hora apontando para sua máquina local.

---

## 3. Passo a Passo de Deploy na VPS (`root@83.136.219.44`)

### 3.1 Enviar código para `/opt/endocrino-andreza`
No servidor (ou via `git clone` / `rsync`):
```bash
mkdir -p /opt/endocrino-andreza
cd /opt/endocrino-andreza
# Clone seu repositório aqui (ou copie via scp/rsync excluindo node_modules e .next)
```

### 3.2 Configurar variáveis secretas em `.env.vps`
```bash
cd /opt/endocrino-andreza
cp deploy/.env.vps.example .env.vps
chmod 600 .env.vps

# Gere duas chaves aleatórias de 64 caracteres hex:
openssl rand -hex 32
openssl rand -hex 32
```
Edite `.env.vps` preenchendo `POSTGRES_PASSWORD`, `APP_ENCRYPTION_KEY`, `SESSION_SECRET`, `SEED_ADMIN_PASSWORD` e `GEMINI_API_KEY`.

### 3.3 Subir banco + app e aplicar migrations/seed (tudo em Docker Node 24)
```bash
cd /opt/endocrino-andreza

# 1. Subir PostgreSQL e App
docker compose -f docker-compose.vps.yml --env-file .env.vps up -d --build

# 2. Aplicar migrations no banco exclusivo (endocrino-postgres)
docker compose -f docker-compose.vps.yml --env-file .env.vps run --rm endocrino-migrator npm run db:migrate

# 3. Criar usuário admin, settings e 7 presets clínicos
docker compose -f docker-compose.vps.yml --env-file .env.vps run --rm endocrino-migrator npm run db:seed

# (Opcional — apenas para demonstração inicial com Mel, Bidu, Mia, Bob e Luna)
# docker compose -f docker-compose.vps.yml --env-file .env.vps run --rm endocrino-migrator npm run db:seed:demo

# 4. Verificar saúde local antes de mexer no Nginx
curl -s http://127.0.0.1:3010/api/health
```
Deve retornar `{"ok":true}` sem ter tocado em nenhum serviço do `biopet`.

### 3.4 Ativar Nginx + HTTPS (Certbot) com validação prévia
```bash
cp /opt/endocrino-andreza/deploy/nginx/endocrino-andreza.conf /etc/nginx/sites-available/endocrino-andreza
# O arquivo já vem configurado com andrezamoreiravet.com, www.andrezamoreiravet.com e app.andrezamoreiravet.com

ln -sf /etc/nginx/sites-available/endocrino-andreza /etc/nginx/sites-enabled/endocrino-andreza

# Sempre valide a sintaxe antes de recarregar o Nginx!
nginx -t && systemctl reload nginx

# Emita o certificado SSL Let's Encrypt:
certbot --nginx -d andrezamoreiravet.com -d www.andrezamoreiravet.com -d app.andrezamoreiravet.com
```
*(Se usar apenas `sslip.io` no bloco `app.`, remova temporariamente o primeiro `server {}` da landing ou aponte apenas `-d app.83-136-219-44.sslip.io` no Certbot.)*

### 3.5 Agendar Backup Diário (03:30 da manhã)
```bash
chmod +x /opt/endocrino-andreza/deploy/scripts/backup-endocrino.sh
# Teste uma execução manual:
/opt/endocrino-andreza/deploy/scripts/backup-endocrino.sh

# Adicione ao crontab (crontab -e):
# 30 3 * * * /opt/endocrino-andreza/deploy/scripts/backup-endocrino.sh >> /var/log/endocrino-backup.log 2>&1
```

### 3.6 Ativar WhatsApp Automático (Evolution API v2.4.0-rc2)
O sistema usa a instância dedicada da Andreza já existente na Evolution API (`v2.4.0-rc2`, em `https://evolution.biopetvet.com`) sem tocar nas instâncias do `biopet`.

#### Opção Rápida (1 comando — recomendada)
Após enviar o código atualizado (`git pull`) para `/opt/endocrino-andreza`:
```bash
bash /opt/endocrino-andreza/deploy/scripts/setup-whatsapp-evolution.sh
```
O script já aponta por padrão para `https://evolution.biopetvet.com`, solicita apenas a `EVOLUTION_API_KEY` (sem exibir no terminal), descobre/valida a instância, gera o `WHATSAPP_CRON_SECRET`, atualiza o `.env.vps` (`chmod 600`), roda a migration, reconstrói o `endocrino-app`, configura o `crontab` automaticamente e executa o smoke test local.

#### Opção Manual
1. Preencha no `/opt/endocrino-andreza/.env.vps`:
```bash
EVOLUTION_API_BASE_URL=https://evolution.biopetvet.com
EVOLUTION_API_KEY=SUA_API_KEY_DA_INSTANCIA_OU_GLOBAL
EVOLUTION_INSTANCE_NAME=nome_da_instancia_andreza
# Gere com: openssl rand -hex 32
WHATSAPP_CRON_SECRET=SEGREDO_FORTE_GERADO_COM_OPENSSL
```
2. Reconstrua o migrator, aplique a migration e recrie o container da aplicação:
```bash
cd /opt/endocrino-andreza
docker compose -f docker-compose.vps.yml --env-file .env.vps build endocrino-migrator
docker compose -f docker-compose.vps.yml --env-file .env.vps run --rm endocrino-migrator npm run db:migrate
docker compose -f docker-compose.vps.yml --env-file .env.vps up -d --build
```
3. Agende o cron local (roda a cada 15 min entre 08h e 20h, horário da VPS em Brasília):
```bash
chmod +x /opt/endocrino-andreza/deploy/scripts/whatsapp-cron.sh
# Teste manual:
/opt/endocrino-andreza/deploy/scripts/whatsapp-cron.sh

# No crontab (crontab -e):
# */15 8-20 * * * /opt/endocrino-andreza/deploy/scripts/whatsapp-cron.sh >> /var/log/endocrino-whatsapp-cron.log 2>&1
```
4. No painel `/config`, clique em **Atualizar status** (ou **Conectar WhatsApp** para gerar o QR Code) e faça um envio de teste.

---

## 4. Atualizações Futuras (Zero Downtime no `biopet`)
```bash
cd /opt/endocrino-andreza
git pull
docker compose -f docker-compose.vps.yml --env-file .env.vps up -d --build
# Se houver nova migration:
# docker compose -f docker-compose.vps.yml --env-file .env.vps build endocrino-migrator
# docker compose -f docker-compose.vps.yml --env-file .env.vps run --rm endocrino-migrator npm run db:migrate
```
