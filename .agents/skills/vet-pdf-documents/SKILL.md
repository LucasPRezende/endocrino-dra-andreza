---
name: vet-pdf-documents
description: >-
  Use this skill when building or modifying PDF document generators for simple prescriptions, compounded prescriptions, lab exam orders, referral reports, payment receipts, or monthly clinic settlement statements.
  Defines branding, numbering, calculation rules, and digital signature readiness.
---

# Gerador de Documentos PDF Timbrados (A4)

## 1. Padrão Visual e Identidade
- Formato **A4** usando `@react-pdf/renderer` (sem dependência de Chromium em runtime na VPS).
- Paleta: `#512462` (roxo), `#F3ECF6` (lavanda), `#10B981` (esmeralda), `#1E293B` (texto).
- Cabeçalho com logo oficial + `Médica Veterinária Andreza Moreira · CRMV-RJ Nº 17386`.
- Dados obrigatórios: identificação do **Responsável Legal** (convenção CRMV, nunca "Tutor") e do Pet, data/cidade, código único do documento (`RX-`, `REC-`, `EX-`, `CR-`, `EXT-`) e bloco reservado para carimbo PAdES no rodapé (compatível com Gov.br no início e assinatura automática e-CPF A1 no futuro).
- Persistir snapshot imutável em `documents.payload_json` e nunca salvar o PDF em `public/`.

## 2. Regras por Tipo de Documento
1. **Receita Simples (`rx_simple`):** aceita templates/presets reutilizáveis (`prescription_templates`), via de uso, apresentação, quantidade e posologia.
2. **Receita Manipulada (`rx_compounded`):** fórmula estruturada (ativo, concentração, forma farmacêutica, veículo, frequência, dias) com cálculo automático `total_unidades = doses_por_dia * dias_tratamento` (+ margem opcional).
3. **Pedido de Exames (`lab_order`):** injeta quadro automático de preparo conforme os testes selecionados (Supressão com Dexametasona basal/4h/8h, ACTH / pós-Trilostano com janela horária exata, Curva Glicêmica mantendo rotina, jejum de 8–12h para perfil lipídico/T4/frutosamina).
4. **Laudo de Contra-referência (`referral_report`):** puxa dados da `ClinicalNote`, exames confirmados e medicações em vigor, destacando alertas clínicos/anestésicos para o colega veterinário.
5. **Recibo de Pagamento (`payment_receipt`):** numeração sequencial `REC-YYYY-NNNN`, nome/CRMV-RJ/`cpf_cnpj` da profissional, nome/CPF do **Responsável Legal**, nome do pet, discriminação dos serviços, valor numérico e por extenso, forma de pagamento (`Pix`, `Cartão`, `Dinheiro`, `Transferência`), data e cidade.
6. **Extrato Mensal de Clínica (`clinic_settlement_pdf`):** lista cronológica dos atendimentos do mês com data, pet, tipo (`1ª Consulta`, `Retorno`, `Curva`) e taxa de sala, total consolidado e status de fechamento.
