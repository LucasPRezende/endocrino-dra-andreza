---
name: security-audit
description: >-
  Use this skill when completing a sprint or when creating or modifying authentication, API routes, Server Actions, file uploads, storage, or digital certificate handling.
  Runs a security and LGPD checklist tailored to the veterinary system.
---

# Auditoria de Segurança e LGPD

Execute este checklist ao finalizar cada sprint ou ao tocar em rotas, arquivos, autenticação ou dados sensíveis.

## Checklist de Verificação
1. **Autenticação e Autorização:**
   - Toda API Route e Server Action valida sessão explicitamente no início do handler (não confiar apenas no middleware).
   - Existe teste automatizado confirmando retorno `401` quando chamado sem sessão válida.
   - Senhas armazenadas com `Argon2id`; login possui rate limiting contra força bruta; sessão usa cookie `HttpOnly`, `Secure` (em produção) e `SameSite=Lax`.
2. **Validação e Banco de Dados:**
   - Todos os inputs (`body`, `params`, `query`) validados com `Zod`.
   - Zero SQL cru com interpolação de strings; usar exclusivamente Drizzle ORM parametrizado.
3. **Uploads e Arquivos Privados:**
   - Nenhum PDF de exame, receita, recibo, laudo ou `.pfx` armazenado em `public/`.
   - Rota de download exige autenticação, bloqueia *path traversal* (`path.resolve` contido no diretório raiz) e serve com `Content-Type` seguro / `X-Content-Type-Options: nosniff`.
   - Uploads validam magic bytes reais (PDF/JPG/PNG) e respeitam limite de tamanho.
4. **Certificado Digital (`.pfx`) e Segredos:**
   - Arquivo `.pfx` criptografado em repouso com `AES-256-GCM` usando chave mestra em variável de ambiente.
   - Senha/PIN do certificado **nunca** salva no banco de dados nem registrada em logs.
   - `.env` e chaves ausentes do histórico/working tree rastreado pelo Git.
5. **Headers HTTP e Auditoria:**
   - Configurar `CSP`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` e `Referrer-Policy`.
   - Ações críticas (login, falha de login, emissão/assinatura de documento, criação/alteração/baixa financeira, exportação/backup) gravadas em `audit_logs`.
