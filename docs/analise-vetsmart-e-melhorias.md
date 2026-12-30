# Análise do VetSmart Prontuário & Oportunidades de Melhoria

**Profissional:** Médica Veterinária Andreza Moreira · **CRMV-RJ Nº 17386**  
**Data da análise e migração:** 21/12/2026  
**Finalidade:** registrar tudo o que foi observado na conta do **VetSmart Prontuário** (Plano Básico) durante a extração e migração dos dados reais (2022–2026), e priorizar melhorias úteis para o sistema próprio de endocrinologia veterinária volante.

> **Nota LGPD e Privacidade:** este documento contém exclusivamente estruturas de tela, campos, fluxos operacionais e estatísticas agregadas/anonimizadas. Nenhum dado pessoal identificável de Responsáveis Legais ou pacientes foi registrado aqui.

---

## 1. Contexto da Análise e Resumo da Migração Concluída

Em **21/12/2026**, foi realizada uma inspeção completa em modo somente leitura no **VetSmart Prontuário** (`prontuario.vetsmart.com.br` + `conta.vetsmart.com.br`), seguida da migração integral para o banco PostgreSQL de produção na VPS (`app.andrezamoreiravet.com`).

### Arquitetura Técnica Observada no VetSmart
- Aplicação web SPA em `prontuario.vetsmart.com.br`.
- Backend baseado em Parse Server (`parse.vetsmart.com.br/parse/classes/*` e cloud functions como `getClinicUserInvites` e `getProductCatalog`), com autenticação via headers da sessão (e ocorrências ocasionais de erro transitório CORS / HTTP 503 em paginações rápidas).
- Visualização e emissão de prescrições renderizadas dentro de `iframe` em `widget.vetsmart.com.br`, com links públicos de cópia digital em `atendimento.vetsmart.com.br/r/<uuid>`.
- Gestão de conta e resumo da clínica centralizados em `conta.vetsmart.com.br/editar`.

### Resumo da Migração Aplicada na VPS (21/12/2026)
- **Backup prévio salvo:** `/opt/endocrino-andreza/backups/pre-vetsmart-import-20261221-204933.sql.gz`.
- **Base de demonstração removida:** 5 Responsáveis Legais demo, 5 pacientes demo, 5 documentos demo, 1 exame demo, 7 PDFs antigos, 4 clínicas exemplo, 3 blocos de agenda, 1 fechamento demo e 9 lançamentos financeiros `[Demo]`.
- **Configurações preservadas:** `users` (1), `sessions` (2), `settings` (1), `prescription_templates` (7) e trilha `audit_logs` (com registros `vetsmart.import` e `demo.cleanup`).
- **Dados reais importados (2022–2026):**
  - **65 Responsáveis Legais** (`tutors`) — CPF/documento, contatos, endereço, cidade, observações internas e identificador `[VetSmart: <slug>]`.
  - **76 Pacientes** (`pets`) — **70 caninos** e **6 felinos**, sendo **1** com registro de óbito (`(Óbito)` + `[Registro VetSmart: ÓBITO]`). Vínculo 100% resolvido (0 sem vínculo, 0 ambíguos).
  - **41 Consultas + SOAP** (`appointments` + `clinical_notes`) — 24 consultas padrão e 17 detalhadas (3 registros explicitamente excluídos no VetSmart foram ignorados).
  - **147 Marcadores de Peso** (`lab_markers` com código `WEIGHT`) — 145 pesagens do histórico + 2 pesos atuais vindos do cabeçalho da ficha.
  - **378 Documentos com PDF A4 timbrado gerado** (`documents` + arquivos privados em `/data/uploads`):
    - **329** `rx_simple` (290 receitas simples + 39 receitas de controle especial identificadas no título e nas observações).
    - **34** `lab_order` (solicitações de exames com indicação clínica e lista completa).
    - **15** `referral_report` (todos os registros de `Atestados/Termos` eram encaminhamentos/cartas para especialistas).
  - **Confiabilidade da geração de PDF:** `378 / 378` gerados sem fallback e sem erros (`pdfFallbackCount: 0`, `pdfErrorsCount: 0`).

---

## 2. Mapeamento Completo do que Foi Observado no VetSmart

### 2.1 Navegação e Módulos (Plano Básico × Plano PRO)

| Item do Menu Lateral | Rota Observada | Status na Conta (Plano Básico) | Observações |
| :--- | :--- | :--- | :--- |
| `Primeiros passos` | — | Liberado | Onboarding inicial da conta |
| `Trocar de Clínica` | `/selecionar-clinica` | Liberado | Suporte multi-clínica |
| `Início` | `/inicio` | Liberado | Tela inicial de atalhos |
| `Painel de Controle` | `/painel` | **Bloqueado (PRO)** | Exibe prévias borradas e botão `Baixar Balanço Financeiro` |
| `Responsáveis` | `/tutor` | Liberado | Lista paginada (10/página), busca, ordenação, filtro, `EXPANDIR TUDO` |
| `Animais` | `/animal` | Liberado | Lista paginada (10/página), filtro padrão `Animal vivo` |
| `Histórico` | `/historico` | Liberado | Timeline global com filtro por tipo, ano (2016–2030) e mês |
| `Retornos` | `/retorno` | Liberado | Sem registros cadastrados na conta |
| `Agenda` | `/agenda` | **Bloqueado (PRO)** | Exige upgrade |
| `Internação` | — | **Bloqueado (PRO)** | Exige upgrade |
| `Modelos Personalizados` | `/modelo` | **Bloqueado (PRO)** | Exige upgrade |
| `Vacinas` | `/vacina` | Liberado | Sem registros cadastrados na conta |
| `Protocolos de Vacinas` | `/protocolo/vacina` | **Bloqueado (PRO)** | Exige upgrade |
| `Insumos` | `/insumo` | **Bloqueado (PRO)** | Exige upgrade |
| `Serviços` | `/servico` | **Bloqueado (PRO)** | Exige upgrade |
| `Financeiro` | `/financeiro/entrada` | **Bloqueado (PRO)** | Exibe chamada para relatório de balanço financeiro |
| `Ajuda` | Submenu | Liberado | `Central de Ajuda`, `Termos de Uso`, `Políticas de Privacidade` |

**Barra Superior:**
- Busca global (`Buscar responsável, animal ou ID`).
- Dropdown `Adicionar Cadastro`.
- Botão `Assistente Vetsmart`.
- Botão de Ajuda (`?`).
- Menu de perfil (`Gerenciar minha conta`, `Configurações do Médico Veterinário`, `Configurações da Clínica`, link do site institucional e `Sair da conta`).

---

### 2.2 Configurações e Conta

1. **Configurações da Clínica (`/configuracao-clinica`) — 7 abas:**
   - `Dados Cadastrais`: nome da clínica, CRMV, registro MAPA, CNPJ, endereço, contatos, redes sociais, prévia de documento, `Solicitar Transferência da Clínica` e `Solicitar Exclusão da Clínica`.
   - `Informações de Documentos`: cor/tema, upload de logo, orientações gerais de rodapé e toggle **`Incluir Consulta`** (anexa horário da consulta e anamnese automaticamente nas prescrições digitais).
   - `Gerenciar Acessos`: listagem de usuários da clínica e convite de novos acessos (travado no Plano PRO).
   - `Gerenciar Assinatura`: opções de upgrade (`Plano PRO`, `Módulo Fiscal`, `Módulo Internação`).
   - `Horário de Atendimento`: grade semanal da clínica.
   - `Configurações Gerais`: parâmetros clínicos de internação, níveis de risco e tags de agendamento.
   - `Opção de Compra`: toggles para embutir links de compra (ecossistema Petlove) nas prescrições compartilhadas.

2. **Configurações do Médico Veterinário (`/configuracao-medico-veterinario`) — 2 abas:**
   - `Assinatura do Usuário`: assinatura, CRMV, registro MAPA e numeração sequencial para receituário de controle especial.
   - `Certificado Digital`: orientações de assinatura ICP-Brasil / Web PKI.

3. **Gerenciar Minha Conta (`conta.vetsmart.com.br/editar`):**
   - Dados básicos/complementares da profissional, localização, preferências de comunicação, resumo da clínica (`65 Responsáveis e 76 Animais · Plano Básico`), `EXCLUIR MINHA CONTA` e logout em outros dispositivos.

---

### 2.3 Estrutura de Cadastros e Prontuário

#### Ficha do Responsável Legal (`/tutor/<id>`)
- **Seções expansíveis:**
  - `Identificação do Cliente`: CPF/CNPJ/Documento, RG, Data de nascimento, Identidade Estrangeira.
  - `Informações de Contato`: Celular, Telefone, E-mail.
  - `Endereço do Cliente`: CEP, Endereço, Número, Complemento, Estado, Cidade, Bairro.
  - `Observações Internas do Cliente`.
- **Cards vinculados:** `Animais` (paginado em blocos de 5), `Financeiro do Responsável`, `Históricos de Registros`, `Lembretes para o Responsável`, `Vendas`, `Orçamentos`, `Contas a receber` e `Créditos do Responsável`.

#### Ficha do Paciente (`/animal/<id>`)
- **Filtro padrão na listagem `/animal`:** `Animal vivo = Sim` (mostra 75 ativos; ao limpar ou filtrar `Não`, exibe o paciente com badge **`ÓBITO`**).
- **Cabeçalho:** Nome, `ID` numérico, raça, idade, peso atual, ação `ACESSAR RESPONSÁVEL`, `Editar`, `Excluir`.
- **Seções expansíveis:**
  - `Dados Complementares do Animal`: Data de Nascimento, Sexo, Castrado, Porte, Pelagem, Temperamento, Espécie, RGA, Microchip, Plano de Saúde, Nº da Carteirinha, Data de Expiração, Alergias, Doenças Crônicas, Outras Informações.
  - `Observações Internas do Animal`.
  - `Informações do(a) Responsável`: Nome, Documento, Celular, Telefone.
- **15 Abas do Prontuário:**
  1. `Histórico` *(timeline unificada + botão `Resumir histórico clínico`)*
  2. `Pesos`
  3. `Consultas` *(suporta `Consulta padrão` e `Consulta detalhada`, além de flag `É Retorno?`)*
  4. `Vacinas`
  5. `Prescrições`
  6. `Exames` *(solicitações)*
  7. `Agendamentos` 🔒 PRO
  8. `Retornos`
  9. `Atestados e Termos`
  10. `Medicamentos`
  11. `Cirurgias`
  12. `Internação` 🔒 PRO
  13. `Anexos`
  14. `Orçamentos`
  15. `Vendas`

---

### 2.4 Exportação, Compartilhamento e Limitações Encontradas

- **Sem exportação nativa em lote:** não foi encontrado nenhum botão de exportar CSV, Excel, JSON, backup completo ou API/webhook em nenhuma tela do Plano Básico (nem nas configurações, nem na conta, nem nas listagens). Mesmo no Plano PRO, o único botão exibido é `Baixar Balanço Financeiro`.
- **Sem opção de download LGPD autoatendimento** em `conta.vetsmart.com.br/editar`.
- **`Compartilhar Histórico` (`/historico/selecionar` e `/animal/<id>/historico/compartilhar`):** não gera download local de PDF/CSV; envia um link somente-leitura via WhatsApp, SMS ou E-mail exigindo o CPF/CNPJ do Responsável Legal (os 4 primeiros dígitos servem como senha de acesso).
- **Emissão por documento individual (`/prescricao/<id>`):** oferece `Imprimir Prescrição`, `Baixar Prescrição em PDF` e `Enviar Cópia Digital` (link público `atendimento.vetsmart.com.br/r/<uuid>`).
- **Peculiaridades técnicas encontradas durante a extração:**
  - Os cards da listagem `/animal` usam `onClick` em React (sem `<a href>` direto).
  - A paginação do `/historico` repete o 5º item entre páginas adjacentes (`01 - 05` e `05 - 10`), exigindo deduplicação rigorosa.
  - Em casos raros, a captura no DOM encontrou a seção `Observações Internas do Animal` recolhida em 2 fichas e 3 consultas marcadas como `Registro excluído por:`.

---

## 3. Radiografia Real de Uso (2022–2026)

A consolidação completa dos 5 anos de histórico (**220 datas** em `/historico`, **564 registros deduplicados**, `2021` sem registros) revela exatamente como a Médica Veterinária Andreza Moreira utiliza o prontuário no dia a dia:

| Tipo de Registro no VetSmart | 2022 | 2023 | 2024 | 2025 | 2026 | Total | % do Total |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `Receita Simples` | 1 | 3 | 28 | 119 | 139 | **290** | 51,4% |
| `Peso` | 0 | 4 | 15 | 57 | 69 | **145** | 25,7% |
| `Receita de Controle Especial` | 1 | 3 | 1 | 15 | 19 | **39** | 6,9% |
| `Solicitação de Exames` | 0 | 2 | 4 | 13 | 15 | **34** | 6,0% |
| `Consulta padrão` | 1 | 1 | 4 | 15 | 3 | **24** | 4,3% |
| `Consulta detalhada` | 0 | 0 | 3 | 0 | 14 | **17** | 3,0% |
| `Atestados/Termos` *(100% encaminhamentos)* | 0 | 0 | 5 | 9 | 1 | **15** | 2,7% |
| **Total deduplicado** | **3** | **13** | **60** | **228** | **260** | **564** | **100%** |

*Outros módulos com **0 registros** em todo o período de 2022–2026:* `Vacinas`, `Retornos`, `Anexos`, `Exames` (arquivos anexados), `Medicamentos` avulsos, `Cirurgias`, `Orçamentos` e `Vendas`.

### Padrões Reais Identificados
1. **Receituário é o coração do volume (58,3%):** 329 das 564 entradas são prescrições (`290` simples + `39` controle especial), e cerca de **95% delas** foram redigidas em texto livre no campo `Observações` (`284/290` simples e `31/39` controle especial sem produto estruturado do bulário).
2. **Receitas mistas na mesma folha:** é prática recorrente misturar itens de farmácia humana, agropecuária/uso veterinário e manipulados na mesma prescrição quando facilita a adesão do Responsável Legal.
3. **Blocos longos de educação ao Responsável Legal:** prescrições de insulina e trilostano incluem rotineiramente textos extensos de orientação (homogeneização, armazenamento, seringas, dieta, rotina aferição → alimento → insulina, sinais de hipo/hiperglicemia, política de retorno via WhatsApp em até 48h e responsabilidades do Responsável Legal).
4. **Pesagem rápida frequente (25,7%):** 145 registros avulsos de peso mostram que registrar peso fora de uma consulta SOAP completa é parte essencial do acompanhamento endócrino.
5. **Evolução para consultas mais estruturadas em 2026:** `Consulta detalhada` saltou de `0` em 2025 para `14` em 2026 (contra apenas `3` padrão), confirmando ganho de valor em anamnese/exame físico bem organizados.
6. **100% dos `Atestados/Termos` eram encaminhamentos:** todos os 15 documentos desse tipo foram cartas de encaminhamento para especialistas (cardiologia, nefrologia, dermatologia, gastroenterologia e internação).
7. **Completude cadastral herdada (oportunidade de higienização gradual):**
   - **Responsáveis Legais (65):** `49` sem telefone preenchido, `12` com CPF, `19` com cidade, `21` com endereço completo, `4` com e-mail.
   - **Pacientes (76):** `65` com data de nascimento, `65` com peso no cabeçalho, `1` com alergia registrada, `1` com status de óbito.

---

## 4. O que Vale Incorporar ao Sistema da Andreza

### 4.1 Prioridade Alta — Impacto Imediato no Dia a Dia

1. **Status de Óbito / Paciente Inativo (`deceasedAt` + filtro padrão "Ativos")**
   - *Por quê:* evita o risco delicado de enviar lembrete automático de retorno no WhatsApp para um paciente que já veio a óbito (como o caso migrado do VetSmart) e mantém a listagem mais limpa.
   - *Como:* adicionar `deceasedAt` / `isActive` em `pets`, badge discreto `Óbito` no prontuário e filtro padrão `Ativos` na tela de pacientes, excluindo falecidos da fila de retornos.

2. **Biblioteca de Blocos de Orientação Reutilizáveis + Presets Reais dela em `/modelos`**
   - *Por quê:* receitas representam **58,3%** do histórico e carregam blocos extensos e repetitivos de orientação (insulina, hipo/hiperglicemia, trilostano/HAC, levotiroxina, suporte hepático, política de WhatsApp 48h, responsabilidades do Responsável Legal).
   - *Como:* cadastrar esses textos como presets e permitir **anexar blocos de orientação em 1 clique** via checkboxes no rodapé da receita (ex.: `[x] Protocolo Insulinoterapia`, `[x] Sinais de Alerta Trilostano`, `[x] Política WhatsApp 48h`).

3. **Modo "Receita Mista" (Humana + Veterinária + Manipulada na mesma folha)**
   - *Por quê:* ~95% das receitas reais dela são mistas em texto livre ou combinam farmácia humana, veterinária e manipulada em uma única entrega para o Responsável Legal.
   - *Como:* permitir adicionar itens com tag de origem (`Farmácia Humana`, `Uso Veterinário`, `Manipulado`) ou um modo rápido de texto livre estruturado dentro da mesma receita timbrada.

4. **Botão Rápido `"+ Registrar Peso"` no Topo do Prontuário**
   - *Por quê:* pesagem avulsa é o **2º registro mais usado** (145 registros, 25,7%).
   - *Como:* modal leve direto no cabeçalho do paciente pedindo apenas `Peso (kg)`, `ECC (1–9 opcional)`, `Data` e `Observação`, gravando diretamente em `lab_markers` (`WEIGHT`) e atualizando o gráfico evolutivo na hora.

5. **Linha do Tempo Unificada (`Histórico`) + Botão `Resumir histórico clínico` (IA)**
   - *Por quê:* no VetSmart, a aba `Histórico` junta pesos, consultas, receitas, pedidos e encaminhamentos numa única visão cronológica; no nosso sistema hoje cada tipo fica em sua própria aba.
   - *Como:* adicionar aba **`Histórico`** no prontuário consolidando tudo por data (com filtro rápido por tipo) + botão opcional para a Gemini API gerar um resumo clínico conciso (marcado claramente como apoio/revisão humana) antes de um retorno.

6. **Preset Dedicado de "Carta de Encaminhamento para Especialista"**
   - *Por quê:* todos os 15 documentos de `Atestados/Termos` eram encaminhamentos para outros especialistas (cardio, nefro, dermato, gastro, internação), além da contra-referência de retorno às clínicas parceiras.
   - *Como:* oferecer templates rápidos por especialidade pré-preenchidos com resumo do caso, medicações em uso e alertas endócrinos (como risco de corticoides em HAC ou jejum/insulina).

---

### 4.2 Prioridade Média — Evolução e Qualidade de Vida

7. **Badge / Fluxo Próprio para `Receita de Controle Especial` (preparação para Fase 3)**
   - *Por quê:* foram **39 registros** (6,9% do total) marcados como controle especial. Hoje estão salvos em `rx_simple` com `[Controle Especial]`.
   - *Como:* preparar o tipo dedicado para a Fase 3 (e-CPF A1 ICP-Brasil + numeração sequencial `CadastroMAPA` + ponte oficial SIPEAGRO/SNCR), já exibindo badge visual distinto no histórico.

8. **Campos Cadastrais Extras no Paciente e no Responsável Legal**
   - *Paciente:* `Doenças Crônicas` (separado de `Alergias`), `Observações Internas` (que nunca saem em PDF), `Porte`, `Temperamento` e `Plano de Saúde`.
   - *Responsável Legal:* `RG` e `Data de Nascimento` em campos dedicados (hoje preservados em `notes`).

9. **Anexos Gerais do Paciente (além de exames laboratoriais)**
   - *Por quê:* embora não usado no VetSmart (0 anexos), no dia a dia endócrino é útil guardar fotos de lesões dermatológicas/alopecia em Cushing, laudos externos de ultrassom, ecocardiograma e elastografia.
   - *Como:* permitir anexos com categoria (`Laudo de Imagem`, `Foto Clínica`, `Outro`) no mesmo storage privado autenticado fora de `public/`.

10. **Busca Global Rápida no Cabeçalho**
    - *Por quê:* o atalho `Buscar responsável, animal ou ID` no topo economiza vários cliques durante atendimentos volantes no celular ou notebook.

11. **Alerta Gentil de Cadastro Incompleto**
    - *Por quê:* **49 de 65 Responsáveis Legais** vieram do VetSmart sem telefone e **53 de 65** sem CPF.
    - *Como:* exibir um indicador discreto ("Falta WhatsApp" / "Falta CPF") no card do Responsável Legal e no momento de emitir recibo, receita ou disparar confirmação pelo WhatsApp.

12. **Compartilhamento Digital via Link Seguro (Fase 2)**
    - *Por quê:* o conceito de enviar um link somente-leitura protegido (sem app) agrada os Responsáveis Legais; já está previsto no roadmap como **Portal do Responsável Legal** (pré-anamnese, receitas vigentes e diário de glicemia/insulina).

---

### 4.3 O que NÃO Vale Replicar do VetSmart

Com base em **zero registros em 5 anos**, não compensa adicionar complexidade de clínica geral que desvia o foco do sistema:
- Carteira e protocolos de **Vacinas**.
- **Internação** e parâmetros hospitalares.
- **Cirurgias**.
- Controle de estoque / **Insumos**.
- Módulo de **Vendas, Orçamentos e Créditos de Loja**.
- Links comerciais de terceiros embutidos nas receitas (`Opção de Compra`).

---

### 4.4 Onde o Sistema Próprio Já Supera o VetSmart para a Andreza
- **Financeiro Volante real:** taxa de sala por clínica parceira (inclusive em retornos gratuitos), deslocamento domiciliar, fechamento mensal com extrato PDF e DRE líquido — ausente no VetSmart.
- **Exames laboratoriais com IA + revisão humana obrigatória:** extração estruturada via Gemini direto do PDF para marcadores endócrinos (`GLUCOSE`, `FRUCTOSAMINE`, `T4_TOTAL`, `CORTISOL_*`, etc.), sem redigitação manual.
- **Gráficos evolutivos e Curva Glicêmica dedicada:** cálculo automático de nadir, pico, média e faixa alvo.
- **Receita Manipulada com cálculo automático de unidades** (doses/dia × dias + margem de segurança).
- **Pedido de Exames com bloco automático de preparo** (jejum, janela pós-trilostano, LDDST, etc.).
- **Recibo de Pagamento timbrado + Termos CFMV (Resolução nº 1.321/2020) + assinatura digital e-CPF A1 pronta**.
- **Portabilidade total e propriedade dos dados:** banco PostgreSQL próprio com backup diário automático, sem aprisionamento (*lock-in*) em plataforma fechada.
