---
name: db-migration-check
description: >-
  Use this skill whenever creating or modifying the Drizzle ORM / PostgreSQL database schema or migrations.
  Ensures monetary integer precision, required indexes, foreign keys, and reproducible local Docker migrations.
---

# Verificação de Schema e Migrations (Drizzle + PostgreSQL)

Siga estas regras sempre que criar ou alterar tabelas, enums ou migrations do banco de dados.

## Regras Obrigatórias do Schema
1. **Dinheiro em Centavos:** toda coluna monetária (`amount_cents`, `default_room_fee_cents`, etc.) deve ser `integer`, nunca `real`/`doublePrecision`/`float`.
2. **Integridade e Enums:** usar enums explícitos (`species_type`, `location_type`, `visit_type`, `appointment_status`, `document_type`, `finance_direction`, `finance_category`, `finance_status`), chaves estrangeiras tipadas e `NOT NULL` onde aplicável.
3. **Índices Essenciais:**
   - `appointments`: índices em `scheduled_at`, `status` e `next_return_date`.
   - `lab_markers`: índice composto `(pet_id, marker_code, measured_at)`.
   - `financial_entries`: índices em `(competence_date, direction)`, `clinic_id` e `status`.
   - `clinic_settlements`: restrição `UNIQUE (clinic_id, period_ym)`.
   - `tutors`: índices de busca rápida em `phone` e `name`.

## Procedimento de Validação
1. Gerar a migration versionada via Drizzle Kit (nunca depender apenas de `push` em produção).
2. Aplicar a migration no PostgreSQL 16 local (via Docker Compose) e confirmar que sobe do zero sem erros.
3. Garantir que o script de seed inicial (configurações da Dra. Andreza e templates padrão) é **idempotente**.
4. Rodar os testes de banco/integração e confirmar que nenhuma query existente quebrou.
