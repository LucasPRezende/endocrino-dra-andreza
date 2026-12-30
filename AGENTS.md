# Regras do Projeto — Endocrinologia Veterinária (Andreza Moreira)

## 1. Mapa do Repositório
- `/` (raiz): landing page estática (`index.html`, `assets/`, `scripts/`, `tests/`). Os testes existentes (`npm test` — 31 testes) **devem permanecer sempre aprovados**.
- `docs/`: documentação oficial dupla:
  - Técnica: [docs/especificacao-sistema-endocrino.md](docs/especificacao-sistema-endocrino.md)
  - Uso da Andreza (visual / PDF): [docs/apresentacao-sistema-dra-andreza.html](docs/apresentacao-sistema-dra-andreza.html) e [docs/apresentacao-sistema-dra-andreza.pdf](docs/apresentacao-sistema-dra-andreza.pdf)
- `app/` *(a ser criada na Sprint 1)*: sistema Next.js (App Router, TypeScript, Tailwind v4) + Drizzle ORM + PostgreSQL (receberá `app/AGENTS.md` próprio ao iniciar a Sprint 1).

---

## 2. Regra Obrigatória: Documentação Dupla para Toda Nova Feature (Definition of Done)
Qualquer nova feature — seja ao planejar, alterar escopo ou concluir implementação — **deve obrigatoriamente ser documentada em duas frentes** (use a skill `dual-feature-docs`):
1. **Documentação Técnica:** atualizar `docs/especificacao-sistema-endocrino.md` (ou docs técnicos equivalentes) com regras de negócio, modelo de dados, rotas/APIs, segurança e estratégia de testes.
2. **Documentação para Uso da Andreza (em PDF):** atualizar o material voltado para a usuária final em linguagem simples, prática e visual (`docs/apresentacao-sistema-dra-andreza.html` → regerar `docs/apresentacao-sistema-dra-andreza.pdf`, e futuramente o manual de uso das telas em PDF), inspecionando visualmente o PDF gerado.

---

## 3. Identidade Visual e Diretrizes CFMV
- **Profissional:** `Médica Veterinária Andreza Moreira · CRMV-RJ Nº 17386` (atuação volante em clínicas parceiras e domiciliar em Volta Redonda e 11 cidades do Sul Fluminense).
- **Convenção CRMV de Terminologia (Sistema & Documentos):** em todas as telas, rótulos, mensagens e documentos PDF emitidos pelo sistema, utilizar **"Responsável Legal"** / **"Responsáveis Legais"** no lugar de *"Tutor"* / *"Tutores"* (preservando `tutors` / `tutorId` apenas como identificadores técnicos internos de banco/código).
- **Paleta:** `#512462` (roxo principal), `#F3ECF6` (lavanda), `#10B981` (verde esmeralda), `#1E293B` (texto), `#FAFAFA` (fundo).
- **Tipografia:** `Plus Jakarta Sans` (títulos) + `Inter` (corpo).
- **Regra da Landing Page Pública (`index.html`):** nunca utilizar "Dr./Dra." nos textos visíveis nem em `<title>`/`<meta description>` (regra validada por teste automatizado em `tests/page-structure-seo.test.mjs`).

---

## 4. Regras Inegociáveis de Engenharia, Domínio e Segurança (Security by Design)
- **Valores monetários:** armazenar e calcular **sempre em centavos (`integer`)** — nunca usar `float` ou `double`.
- **Financeiro volante:** a taxa de sala da clínica parceira (`room_fee`) é independente do valor cobrado do tutor (`consult = 0` em retorno gratuito ainda lança `room_fee`, salvo isenção explícita).
- **IA com revisão humana obrigatória:** dados extraídos por IA de exames nascem sempre como `draft_ai` e **nunca** alimentam gráficos ou laudos oficiais sem confirmação humana (`verified_at`).
- **Autenticação e autorização em profundidade:** toda API Route e Server Action deve validar a sessão no próprio handler (nunca depender só de middleware ou de UI oculta); validar toda entrada com `Zod` e usar exclusivamente queries parametrizadas via Drizzle ORM.
- **Proteção de arquivos e certificado digital:** nunca salvar exames, receitas, recibos ou `.pfx` em `public/`. Servir apenas por rota autenticada com checagem de magic bytes/extensão e proteção contra *path traversal*. O `.pfx` (e-CPF A1) deve ser criptografado em repouso (`AES-256-GCM`) e o PIN **nunca** pode ser salvo em banco ou logs.
- **Auditoria e segredos:** ações sensíveis (login, falhas de login, emissão/assinatura de documentos, alterações financeiras e backups) devem gravar em `audit_logs`. Nunca commitar `.env`, chaves ou certificados no Git.

---

## 5. Subagentes e Verificação
- Ao delegar tarefas a subagentes em paralelo, atribuir escopos de arquivos bem isolados para evitar conflitos de edição.
- Nenhuma entrega está concluída sem rodar `npm test` na raiz (e, após a Sprint 1, os testes, lint e typecheck de `app/`).
