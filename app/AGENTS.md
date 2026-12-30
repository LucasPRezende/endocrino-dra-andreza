# Regras do Sistema (`app/`) — Endocrinologia Veterinária (Andreza Moreira)

Este diretório contém o monólito Next.js 15 (App Router, TypeScript, Tailwind CSS v4) + Drizzle ORM + PostgreSQL 16.
As regras do `AGENTS.md` da raiz se aplicam integralmente aqui, somadas às diretrizes específicas abaixo.

---

## 1. Security by Design (Obrigatório)
- **Autenticação em profundidade:** toda API Route (`src/app/api/**`) e toda Server Action deve validar a sessão explicitamente no início do próprio handler. Nunca confiar apenas em middleware ou ocultação de UI.
- **Hashing de senhas:** utilizar exclusivamente `node:crypto.argon2Sync` nativo do Node 24+ (Argon2id). **Nunca** instalar pacotes nativos como `argon2` ou `bcrypt`.
- **Cookies de sessão:** `HttpOnly`, `SameSite=Lax`, `Secure` em produção, assinados/verificados com segredo de `SESSION_SECRET`.
- **Validação de entrada:** todo payload (`body`, `params`, `query`, `FormData`) deve ser validado com `Zod` antes de qualquer uso.
- **Banco de dados:** usar exclusivamente queries parametrizadas via Drizzle ORM. É proibido interpolar strings em SQL cru.
- **Arquivos sensíveis e Storage:** nunca salvar exames, receitas, recibos, laudos ou certificados `.pfx` dentro de `public/`. Todo arquivo privado deve ficar sob `STORAGE_ROOT` (fora de `public/`), ser validado por extensão e *magic bytes*, protegido contra *path traversal* (`path.resolve` contido em `STORAGE_ROOT`) e servido somente por rota autenticada.
- **Certificado digital (e-CPF A1 `.pfx`):** criptografar em repouso com `AES-256-GCM` usando `APP_ENCRYPTION_KEY`. A senha/PIN do certificado **nunca** pode ser gravada no banco de dados ou em logs.
- **Auditoria (`audit_logs`):** registrar login, falhas de login, alterações financeiras, emissão/assinatura de documentos e operações de backup/exportação.
- **Segredos:** nunca commitar `.env`, `.env.local`, chaves ou certificados.

---

## 2. Regras de Domínio Inegociáveis
- **Convenção CRMV (`Responsável Legal`):** na interface do sistema, mensagens ao usuário e documentos PDF emitidos, usar sempre **"Responsável Legal"** / **"Responsáveis Legais"** no lugar de *"Tutor"* / *"Tutores"* (mantendo `tutors`/`tutorId`/`TutorDTO` apenas nos identificadores internos).
- **Valores monetários em centavos (`integer`):** todo valor financeiro no banco, DTOs e cálculos deve ser `integer` em centavos (ex.: R$ 60,00 = `6000`). Nunca usar `float` ou `double` para dinheiro. Use `src/lib/money.ts` (`parseBrlToCents` e `formatCentsToBrl`).
- **Financeiro volante e taxa de sala independente:** o custo de sala da clínica parceira (`room_fee`) é independente do valor cobrado do tutor (`consult`). Mesmo em retorno gratuito (`consult = 0`), a taxa de sala continua sendo lançada quando houver uso presencial, salvo isenção explícita.
- **IA com revisão humana obrigatória:** dados extraídos por IA de exames nascem sempre como `draft_ai` e **nunca** alimentam gráficos evolutivos ou laudos oficiais antes da confirmação humana explícita (`verified_at`).

---

## 3. Qualidade e Verificação
- Antes de concluir qualquer entrega em `app/`, executar e confirmar sucesso em:
  - `npm run lint`
  - `npm run typecheck`
  - `npm test`
  - `npm run build` (quando houver alterações de build/rotas)
- Na raiz do repositório, manter `npm test` (31 testes da landing page) 100% aprovado.
