---
name: vet-endocrino-domain
description: >-
  Use this skill when implementing or modifying the veterinary endocrinology medical record, lab markers, evolutionary charts, clinical calculators, or Gemini AI lab report extraction.
  Provides standardized marker codes, clinical formulas, glycemic curve rules, and mandatory human-review constraints.
---

# Domínio Clínico — Endocrinologia Veterinária

## 1. Marcadores Estruturados (`lab_markers.marker_code`)
Usar exatamente estes códigos e unidades padrão:
- **Metabólico & Diabetes:** `GLUCOSE` (`mg/dL`), `FRUCTOSAMINE` (`µmol/L`), `CHOLESTEROL` (`mg/dL`), `TRIGLYCERIDES` (`mg/dL`).
- **Tireoide:** `T4_TOTAL` (`µg/dL`), `T4_FREE` (`ng/dL`), `TSH` (`ng/mL`).
- **Adrenal (Cushing/Addison):** `CORTISOL_BASAL` (`µg/dL`), `CORTISOL_4H` (`µg/dL`), `CORTISOL_8H` (`µg/dL`), `CORTISOL_POST_ACTH` (`µg/dL`).
- **Órgãos-alvo & Biometria:** `ALP` (`U/L`), `ALT` (`U/L`), `CREATININE` (`mg/dL`), `SDMA` (`µg/dL`), `SYSTOLIC_BP` (`mmHg`), `WEIGHT` (`kg`).

## 2. Regras da Curva Glicêmica
- Agrupar medições por sessão/data com `measured_at` (`HH:mm`), `value_numeric` (`mg/dL`) e `meta_json` (`insulin_type`, `insulin_dose_ui`, `feeding_time`).
- Calcular e destacar automaticamente: **Nadir** (menor glicemia e horário), **Pico**, **Média** e **faixa-alvo** configurável (padrão `100–250 mg/dL`).

## 3. Calculadoras Clínicas
- **Insulina (`UI/kg`):** `peso_kg * dose_ui_kg` com sugestão de arredondamento prático para seringas `100 UI` / `40 UI` / caneta.
- **Dose (`mg/kg`):** calcula dose por tomada e dose total diária conforme frequência.
- **Nutrição / Obesidade (`RER` e `MER`):**
  - `RER = 70 * (peso_ideal_kg ^ 0.75)`
  - Aplicar fator de perda de peso ou manutenção para cães/gatos e converter em **gramas/dia de ração** quando a energia metabolizável (`kcal/kg`) for informada.

## 4. Leitura de Exames por IA (Gemini API)
- Usar `gemini-2.5-flash` (ou modelo definido no plugin Gemini API) com `responseSchema` JSON estrito.
- **Privacidade:** enviar apenas o arquivo/texto do laudo laboratorial — nunca enviar CPF, endereço ou dados financeiros do tutor.
- **Revisão humana obrigatória:** toda extração nasce em `lab_reports` com `status = 'draft_ai'`; `lab_markers` oficiais só são gravados/liberados para gráficos após confirmação da Dra. Andreza (`status = 'verified'` e `verified_at = NOW()`).
