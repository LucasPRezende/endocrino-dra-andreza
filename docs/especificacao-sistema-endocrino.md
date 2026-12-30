# Especificação Técnica e de Produto — Sistema Integrado de Endocrinologia Veterinária (Dra. Andreza Moreira)

**Profissional:** Médica Veterinária Andreza Moreira · **CRMV-RJ Nº 17386**  
**Área de atuação:** Endocrinologia e Metabologia Veterinária (cães e gatos) — atendimento volante em clínicas parceiras e domiciliar em **Volta Redonda e 11 cidades do Sul Fluminense (RJ)**  
**Versão do documento:** 1.0 (Especificação de Arquitetura & MVP)

---

## 1. Visão Geral e Objetivos

### 1.1 Contexto Operacional
A landing page atual (`index.html`) já posiciona a marca, os sinais clínicos, o fluxo de atendimento e o canal ético de encaminhamento via WhatsApp. O sistema proposto nasce como o **backoffice clínico, financeiro e documental exclusivo (single-tenant)** da Dra. Andreza Moreira, mantendo a landing page estática e leve no domínio principal e servindo o sistema em `app.seudominio.com.br` (ou `/app`).

Diferente de sistemas veterinários genéricos feitos para clínicas físicas, este sistema é desenhado para a realidade de uma **especialista volante de 3 pontas**:
1. **Dra. Andreza Moreira** (operação mista: celular na rua para agenda, consulta rápida e lançamento financeiro; notebook/tablet para prontuário detalhado, gráficos e documentos).
2. **Clínicas Parceiras & Colegas Veterinários** (aluguel de sala por consulta, encaminhamento de casos e contra-referência ética).
3. **Responsáveis Legais & Pets** (atendimento clínico crônico com retornos recorrentes de 15, 30, 90 ou 180 dias).

> **Convenção CRMV de Terminologia:** por norma do CRMV, toda a interface do sistema, mensagens e documentos emitidos exibem **"Responsável Legal"** / **"Responsáveis Legais"** no lugar de *"Tutor"* / *"Tutores"*. Nos schemas de banco (`tutors`, `tutor_id`) e contratos técnicos internos (`TutorDTO`, `/api/tutors`), mantemos os nomes originais para preservar compatibilidade das migrations.

### 1.2 Escopo por Fases

| Fase | Foco | Escopo |
| :--- | :--- | :--- |
| **Fase 1 — MVP (v1)** | Operação diária da Dra. Andreza | **1. Financeiro Volante** (taxa de sala por consulta, retornos, domiciliar, fechamento mensal por clínica, recibo de pagamento e DRE)<br>**2. Prontuário Endocrino + Exames com IA** (SOAP, marcadores estruturados, leitura de PDF via Gemini com revisão humana, curva glicêmica e calculadoras)<br>**3. Gerador de PDFs Timbrados** (Receita simples + presets, receita manipulada com cálculo automático, pedido de exames com preparo, laudo de contra-referência e **recibo de pagamento**)<br>**4. Agenda Regionalizada + WhatsApp 1 clique** (blocos por cidade/clínica e central de confirmações/retornos via `wa.me`) |
| **Fase 2** | Experiência do Tutor & Escala | Portal do Tutor via link seguro (sem app): pré-anamnese digital, carteirinha/receitas vigentes, diário domiciliar de glicemia/insulina, sinal via Pix e link rápido de encaminhamento para clínicas parceiras |
| **Fase 3** | Controlados & Automação Fiscal | Fluxo de medicamentos sujeitos a controle especial (integração/ponte com SIPEAGRO/MAPA e SNCR/ANVISA), assinatura automática e-CPF A1 no backend e emissão de NFS-e |

---

## 2. Estudo de Certificado Digital e Conformidade Regulatória

Como a Dra. Andreza hoje assina pelo **Gov.br**, planeja adquirir um **certificado digital próprio**, e no futuro pretende prescrever **medicamentos controlados**, a escolha do certificado impacta diretamente a arquitetura do gerador de PDFs e a aceitação das receitas em farmácias humanas e veterinárias.

### 2.1 Níveis de Assinatura Eletrônica (Lei nº 14.063/2020)

1. **Assinatura Simples** (ex.: colar imagem de assinatura/carimbo no PDF): **não tem validade jurídica** para receitas veterinárias digitais, servindo apenas para identificação visual em documentos impressos e assinados à caneta.
2. **Assinatura Avançada** (ex.: **Gov.br níveis Prata ou Ouro**): vinculada ao signatário com detecção de alteração. Aceita pelo CFMV em vários cenários de receitas comuns e atestados simples, **porém**:
   - **Não atende** à exigência estrita de assinatura qualificada para **medicamentos controlados**, **receitas magistrais (manipuladas) controladas** ou drogarias que validam exclusivamente via ICP-Brasil no portal do ITI (`validar.iti.gov.br`).
   - **Não possui API aberta/simples** para um sistema próprio assinar o PDF em 1 clique (exige baixar o PDF, subir no portal/app Gov.br e reenviar ao prontuário).
3. **Assinatura Qualificada (Certificado Digital e-CPF padrão ICP-Brasil)**: nível máximo previsto em lei, exigido pela **Resolução CFMV nº 1.465/2022** e normas sanitárias para prescrições eletrônicas de controle especial e aceito universalmente por farmácias de manipulação veterinárias e drogarias humanas.

### 2.2 O que Muda no Futuro Quando Entrarem Receitas de Controlados

- **Equivalência Jurídica A1 vs. A3:** perante a MP nº 2.200-2/2001, a Lei nº 14.063/2020, as Resoluções CFMV nº 1.321/2020 e nº 1.465/2022, o MAPA e a ANVISA, **e-CPF A1** e **e-CPF A3 (físico ou nuvem)** são ambos *Assinatura Eletrônica Qualificada (ICP-Brasil)* com **validade jurídica idêntica** (validáveis no `validar.iti.gov.br` e no `BRy Verifica`).
- **Controlados de Uso Veterinário (Portaria MAPA nº 837/2025 — DOU 02/01/2026, que substituiu a IN nº 35/2017):**
  - Exige cadastro ativo da médica veterinária no **SIPEAGRO** (acessado via Gov.br).
  - **Industrializados controlados:** exigem *Notificação de Receita Veterinária* emitida e numerada exclusivamente no **SIPEAGRO** (1 produto por notificação).
  - **Preparações magistrais (manipulados) controladas (listas A1, A2, A3, B1, C1, C2, C5):** **não** usam notificação do SIPEAGRO — são emitidas no **formulário próprio do prescritor** em **3 vias** (tutor, farmácia, prescritor), com **numeração sequencial própria** (`CadastroMAPA + Sequencial + Ano`) e **assinatura qualificada ICP-Brasil (A1 ou A3)**, dispensando carimbo físico. Validade padrão de **30 dias corridos** (ou **180 dias** se constar expressamente *"uso contínuo"*).
- **Controlados de Uso Humano dispensados em Drogarias (ANVISA — Portaria SVS/MS nº 344/98, RDC nº 873/2024 e RDC nº 1.000/2025 / SNCR):** receita branca em 2 vias digitais exige **assinatura qualificada e-CPF ICP-Brasil (A1 ou A3)** **+** **numeração única nacional e QR Code rastreável no SNCR** (Sistema Nacional de Controle de Receituários) + CPF do tutor para baixa no balcão da drogaria. Um sistema próprio **não** deve inventar numeração de controlado humano sem integração oficial ao SNCR ou uso de plataforma emissora homologada.

*(Um guia comparativo de fornecedores, custos e plataformas para decisão da Dra. Andreza está disponível em `docs/guia-certificado-digital-andreza.pdf`.)*

### 2.3 Comparativo das Opções de Certificado para a Dra. Andreza

| Opção | Tipo / Custo Estimado | Mobilidade (Celular + Notebook) | Integração em 1 Clique no Sistema | Aceitação em Farmácias / Manipulação | Prontidão para Controlados (Futuro) | Veredito |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Gov.br (Prata/Ouro)** | Avançada · Gratuita | Manual (sobe PDF no assinador Gov.br) | Não | Média (receitas simples; pode sofrer recusa em manipulados/controlados) | **Insuficiente** | **Somente transição inicial do MVP** |
| **e-CPF A1 ICP-Brasil** (arquivo `.pfx`, 1 ano) | Qualificada · ~R$ 120–200/ano | **Total** (assina no sistema pelo celular ou PC) | **Sim (nativa PAdES no backend)** | **Máxima** (validável no ITI) | **Sim** (com rascunho + SIPEAGRO/SNCR) | **RECOMENDADA (Melhor Custo-Benefício e Automação)** |
| **e-CPF A3 em Nuvem** (BirdID / VIDaaS / SafeID) | Qualificada · ~R$ 150–300/ano | Boa (autoriza por app no celular) | Complexa (exige API PSC e contrato/fluxo OAuth) | **Máxima** (validável no ITI) | **Sim** (ótima em portais terceiros homologados) | Alternativa se não quiser `.pfx` no servidor |
| **e-CPF A3 Token USB / Cartão** | Qualificada · ~R$ 250–400 (1–3 anos) | **Ruim** (precisa plugar USB no PC) | Não funciona pelo celular | Máxima | Sim | **Não recomendada** para rotina volante |

### 2.4 Estratégia Recomendada (Transição Segura)

1. **Início do MVP (Hoje — Gov.br):** o sistema gera o PDF timbrado já com **bloco visual reservado para carimbo PAdES** no rodapé e código identificador único. A Dra. Andreza baixa o PDF, assina no assinador Gov.br e pode anexar a versão assinada (`signed_pdf_url`) ou enviar direto ao tutor.
2. **Aquisição do Certificado (Recomendação Principal — e-CPF A1 ICP-Brasil `.pfx`):**
   - Ao subir o `.pfx` nas configurações do sistema, o arquivo é **criptografado em repouso** (`AES-256-GCM` com chave de envelope no servidor) e a **senha/PIN do certificado NÃO é salva em banco** — ela é digitada pela Dra. Andreza no momento de assinar (ou mantida em memória apenas em sessão curta autenticada com TOTP), garantindo controle exclusivo da signatária.
   - A assinatura gera PDF padrão **PAdES-BES/LTV** validável em `validar.iti.gov.br`, com carimbo visual contendo nome, CRMV-RJ 17386, data/hora e hash SHA-256.
3. **Fase Futura de Controlados:** o sistema prepara os dados estruturados da prescrição (tutor com CPF/endereço, pet, princípio ativo, posologia e quantidade) e direciona para emissão oficial no **SIPEAGRO** (veterinários) ou portal homologado **SNCR/CRMV-RJ** (humanos), permitindo anexar o PDF oficial gerado de volta ao prontuário do paciente.

---

## 3. Especificação Funcional e Regras de Negócio (MVP v1)

### 3.1 Módulo 1 — Financeiro Volante e Clínicas Parceiras

#### Regras de Negócio
1. **Recebimento Direto:** no modelo padrão do MVP, o tutor paga diretamente à Dra. Andreza (Pix, dinheiro, cartão ou transferência). O valor entra como `income` (receita) vinculado ao atendimento.
2. **Custo de Sala por Consulta Realizada:**
   - Cada `PartnerClinic` possui um `default_room_fee` (ex.: R$ 60,00 por consulta).
   - Ao concluir/registrar um atendimento (`Appointment` com status `completed`) em clínica parceira, o sistema gera automaticamente:
     - Lançamento de **Receita (`consult`)**: preenchido com o valor cobrado do tutor (editável; `0.00` no caso de retorno gratuito dentro do prazo).
     - Lançamento de **Despesa (`room_fee`)**: preenchido automaticamente com `clinic.default_room_fee` (editável caso a clínica faça exceção pontual naquela consulta).
   - **Regra crítica de retorno:** mesmo quando `consult = R$ 0,00` (retorno dentro do prazo de 15 ou 30 dias), a despesa `room_fee` **continua sendo gerada** se houve uso presencial da sala na clínica parceira (com checkbox explícito *"Isentar taxa de sala neste retorno?"* caso alguma clínica não cobre).
   - **Atendimento cancelado ou no-show:** se `status` for `cancelled` ou `no_show`, nenhuma taxa de sala é lançada automaticamente (pode ser lançada manualmente se houver cobrança acordada).
3. **Atendimento Domiciliar (`location_type = 'home'`):**
   - Não gera `room_fee`.
   - Permite informar **Taxa de Deslocamento cobrada do tutor** (`income`, categoria `travel_fee`) e **Custos operacionais do atendimento** (`expense`, categorias `fuel` ou `supply`, como fitas reagentes, lancetas, seringas ou sensor).
4. **Fechamento Mensal por Clínica Parceira:**
   - Tela de conciliação filtrada por `clinic_id` + competência (`YYYY-MM`).
   - Lista todos os lançamentos `room_fee` do período com: *Data, Pet, Tutor, Tipo (1ª Consulta / Retorno), Valor da Sala, Status*.
   - Ao clicar em **"Fechar Mês"**, cria/atualiza um registro em `clinic_settlements` congelando o total e gerando um **Extrato PDF** (para prestação de contas formal) + **Resumo pronto para WhatsApp** com botão de marcar como **Pago** (atualizando `paid_at` de todas as `room_fee` vinculadas).
5. **DRE Simples (Lucro Líquido Real):**
   - `Receita Bruta = SUM(consult + travel_fee + package)` (filtrável por competência/caixa recebido vs. previsto).
   - `Custos Volantes = SUM(room_fee + fuel + supply + card_fee + tax)`.
   - `Lucro Líquido Real = Receita Bruta − Custos Volantes`.
   - Painel também destaca **Contas a Receber de Tutores** (`direction = 'income'` e `status = 'pending'`) e **Repasses/Salas em Aberto** (`direction = 'expense'` e `status = 'pending'`).
6. **Emissão de Recibo de Pagamento (`payment_receipt`):**
   - Gerado em 1 clique a partir de qualquer lançamento de receita pago (`consult`, `travel_fee`, `package`) ou consolidando os itens pagos de um atendimento.
   - Contém numeração sequencial (`REC-YYYY-NNNN`), dados da profissional (nome, CRMV-RJ Nº 17386 e CPF/CNPJ configurável em `settings`), dados do pagador/tutor (nome e CPF quando informado), nome do pet, discriminação dos serviços prestados (ex.: *Consulta Endocrinológica + Taxa de Deslocamento*), valor numérico e por extenso, forma de pagamento (Pix, cartão, dinheiro ou transferência), cidade/data, carimbo/assinatura e botão de envio imediato no WhatsApp.
   - Funciona como comprovante imediato para o tutor no MVP (a emissão automática de NFS-e via prefeitura fica planejada para a Fase 3).

---

### 3.2 Módulo 2 — Prontuário de Endocrinologia e Exames com IA

#### Estrutura de Cadastros
- **Clínica Parceira (`PartnerClinic`):** nome, cidade, endereço, telefone/WhatsApp recepção, contato financeiro, taxa padrão de sala, observações operacionais (ex.: estacionamento, regras de agendamento).
- **Tutor (`Tutor`):** nome completo, CPF (opcional no MVP, obrigatório futuramente para controlados/NFS-e), WhatsApp, e-mail, cidade, endereço (usado no domiciliar).
- **Pet (`Pet`):** vínculo com `Tutor`; nome, espécie (`dog` | `cat`), raça, sexo, castrado (`boolean`), data de nascimento/idade estimada, microship/pelagem, **vínculo opcional de encaminhamento** (`referring_clinic_id`, `referring_vet_name`, `referring_vet_phone`), alergias/comorbidades, dieta habitual (ração, quantidade/dia, petiscos).

#### Atendimento Clínico (SOAP Endocrino)
Cada consulta realizada gera uma `ClinicalNote` vinculada ao `Appointment`:
- **Subjetivo (Anamnese orientada):** checklist rápido dos sinais cardinais (poliúria, polidipsia, polifagia, hiporexia, letargia, intolerância ao calor, agitação/vocalização noturna, ganho/perda de peso, alterações dermatológicas/alopecia, vômito/diarreia) + campo livre.
- **Objetivo (Exame Físico + Biometria):** Peso (`kg`), **ECC (1–9)**, **EMM (normal / perda leve / moderada / grave)**, FC, FR, TPC, temperatura, mucosas, palpação abdominal/tireoide, pressão arterial sistólica (`PAS mmHg`).
- **Avaliação:** hipóteses diagnósticas ou diagnóstico confirmado (tags rápidas: *Diabetes Mellitus, HAC/Cushing, Hipotireoidismo, Hipertireoidismo Felino, Obesidade, Addison, Outro*).
- **Plano:** conduta clínica, dieta calculada, ajuste de dose medicamentosa e **prazo sugerido de retorno** (ex.: 14, 30, 60, 90 dias).

#### Exames Estruturados + Leitura por IA (Gemini API)
1. **Upload:** a Dra. Andreza envia o PDF (ou foto nítida) do exame laboratorial diretamente do celular ou notebook.
2. **Processamento com IA:** o backend envia o arquivo para a **Gemini API** com `responseSchema` JSON estrito instruído a extrair:
   - Data do exame e laboratório de origem.
   - Lista de marcadores encontrados mapeados para os códigos padronizados abaixo, preservando o valor numérico e a unidade original (ex.: normalizando `mg/dL`, `µg/dL`, `ng/dL`, `U/L`).
   - Nível de confiança e trecho literal de origem para facilitar auditoria visual.
3. **Revisão Humana Obrigatória (Regra de Segurança Clínica):**
   - Os valores extraídos pela IA **nunca** vão direto para os gráficos oficiais sem validação.
   - A tela exibe o PDF/imagem lado a lado (ou em abas no mobile) com os campos pré-preenchidos em estado `draft_ai`.
   - Ao conferir, corrigir eventuais divergências e clicar em **"Confirmar e Salvar Exame"**, o sistema grava `verified_at = NOW()` e popula a tabela `lab_markers`.

#### Marcadores Estruturados Suportados (MVP)

| Código (`marker_code`) | Nome de Exibição | Unidade Padrão | Uso Clínico / Gráficos |
| :--- | :--- | :--- | :--- |
| `GLUCOSE` | Glicemia | `mg/dL` | Curva glicêmica / controle DM |
| `FRUCTOSAMINE` | Frutosamina | `µmol/L` | Controle glicêmico de 2–3 semanas |
| `T4_TOTAL` | T4 Total | `µg/dL` | Triagem hipotireoidismo / hipertireoidismo |
| `T4_FREE` | T4 Livre (diálise) | `ng/dL` | Diferenciação tireoidiana |
| `TSH` | TSH Canino | `ng/mL` | Hipotireoidismo canino |
| `CORTISOL_BASAL` | Cortisol Basal | `µg/dL` | Triagem Addison / Cushing |
| `CORTISOL_4H` | Cortisol 4h (Supressão Dexa) | `µg/dL` | Diferenciação HAC |
| `CORTISOL_8H` | Cortisol 8h (Supressão Dexa) | `µg/dL` | Diagnóstico HAC |
| `CORTISOL_POST_ACTH` | Cortisol Pós-ACTH / Pós-Trilostano | `µg/dL` | Monitoramento trilostano / Addison |
| `CHOLESTEROL` | Colesterol Total | `mg/dL` | Perfil metabólico / tireoide / HAC |
| `TRIGLYCERIDES` | Triglicerídeos | `mg/dL` | Perfil lipídico / pancreatite |
| `ALP` | Fosfatase Alcalina (FA) | `U/L` | Marcador clássico em HAC |
| `ALT` | ALT (TGP) | `U/L` | Função/lesão hepatocelular |
| `CREATININE` | Creatinina | `mg/dL` | Função renal (crucial em hipertireoidismo) |
| `SDMA` | SDMA | `µg/dL` | Função renal precoce |
| `SYSTOLIC_BP` | Pressão Arterial Sistólica (PAS) | `mmHg` | Hipertensão secundária a HAC/Hipertireoidismo |
| `WEIGHT` | Peso Corporal | `kg` | Evolução nutricional / ajuste de doses |

#### Gráficos e Calculadoras Clínicas
- **Curva Glicêmica:** agrupa medições por sessão/data com horário (`HH:mm`), valor (`mg/dL`), dose e tipo de insulina aplicada + horário da refeição. Calcula e destaca automaticamente: **Nadir** (menor valor e horário), **Pico**, **Média glicêmica** e faixa-alvo configurável (ex.: 100–250 mg/dL).
- **Linha do Tempo Evolutiva:** gráficos individuais ou sobrepostos (Peso + ECC; Frutosamina; T4 Total; Cortisol pós-trilostano; PAS).
- **Calculadoras Embutidas (Client-side instantâneas):**
  - **Insulina (`UI/kg`):** peso × dose desejada → sugere UI arredondada para seringa de 100 UI ou 40 UI / caneta.
  - **Dose por Peso (`mg/kg`):** cálculo rápido de dose por tomada e diária (trilostano, levotiroxina, metimazol).
  - **Nutrição / Obesidade (RER e MER):** $RER = 70 \times (\text{Peso Ideal em kg})^{0.75}$, aplicando fator de perda de peso ou manutenção para cães e gatos e retornando kcal/dia + gramas de ração se informada a EM (`kcal/kg`) da ração.

---

### 3.3 Módulo 3 — Gerador de Receitas e Documentos (PDF A4 Timbrado)

Todos os documentos compartilham o mesmo **Layout Timbrado A4 "Clássico Editorial"** aprovado pela profissional (`#512462` roxo institucional, `#D8C6E2` filetes/bordas suaves, `#FAF7FC` fundos discretos, logo oficial roxa centralizada + marca d'água sutil no corpo, nome serifado `Andreza Moreira`, linha `Médica Veterinária · CRMV-RJ Nº 17386 · Cadastro MAPA: MV00480272022` — sem título de especialidade nos PDFs —, identificação do Responsável Legal/Pet/Data, rodapé `Atendimento Veterinário Volante · Volta Redonda e Sul Fluminense` com bloco reservado de assinatura digital PAdES + código único de documento).

1. **Receita Simples (`rx_simple`):**
   - Seleção rápida de **Presets/Templates** salvos pela própria Dra. Andreza (ex.: *"Início Insulina NPH/Glargina"*, *"Protocolo Emergência Hipoglicemia"*, *"Reposição Levotiroxina"*).
   - Campos por item: via de uso (uso oral, subcutâneo, tópico, oftálmico), nome do fármaco/apresentação, quantidade de caixas/frascos, posologia detalhada e observações.
2. **Receita Manipulada (`rx_compounded`):**
   - Fórmula estruturada: princípio ativo (ex.: *Trilostano*, *Metimazol*, *Levotiroxina*), concentração por unidade (ex.: `15 mg`), forma farmacêutica (cápsula, biscoito palatável, gel transdérmico, suspensão oral), veículo/excipiente sugerido, frequência diária (`1x/dia`, `2x/dia`, `a cada 12h`), duração em dias (`30`, `60`, `90`).
   - **Cálculo automático de quantidade total:** `total_unidades = doses_por_dia × dias_tratamento` (ex.: `2 × 30 = 60 cápsulas`), com opção de margem extra (+2 unidades para eventuais perdas) antes de imprimir/gerar o PDF.
3. **Pedido de Exames (`lab_order`):**
   - Checklist de exames endócrinos e complementares.
   - **Regra de preparo automático:** ao marcar determinados exames, o sistema injeta automaticamente um quadro destacado de instruções para o tutor e para o laboratório/clínica coletadora:
     - *Teste de Supressão com Baixa Dose de Dexametasona:* coleta basal, aplicação IV de dexametasona, coletas após 4h e 8h; jejum alimentar conforme orientação.
     - *Teste de Estímulo com ACTH / Cortisol pós-Trilostano:* especificar exatamente quantas horas após a administração do trilostano (ex.: 4–6h pós-cápsula com alimento) deve ser feita a coleta.
     - *Curva Glicêmica:* manter rotina normal de alimentação e aplicação de insulina no horário habitual.
     - *Perfil Lipídico / T4 / Frutosamina:* jejum alimentar de 8–12h (água à vontade).
4. **Laudo de Contra-referência (`referral_report`):**
   - Pré-preenchido automaticamente a partir da `ClinicalNote`, dos `LabMarkers` recentes e das prescrições da consulta.
   - Estrutura profissional para o colega veterinário da clínica parceira: *Motivo do encaminhamento, Principais achados clínicos e laboratoriais, Diagnóstico/Suspeita atual, Medicações e doses em vigor, Alertas clínicos (ex.: cuidados anestésicos ou risco de hipoglicemia/crise addisoniana) e Previsão de reavaliação endocrinológica*.
5. **Recibo de Pagamento (`payment_receipt`):**
   - Integrado à tela do atendimento (`/atendimentos/[id]`) e ao painel financeiro (`/financeiro`).
   - Emitido em PDF A4 timbrado logo após confirmar o recebimento (`status = 'paid'`), com código único `REC-YYYY-NNNN`, discriminação dos serviços, valor por extenso, forma de pagamento, cidade/data e assinatura da Dra. Andreza, pronto para envio em 1 clique no WhatsApp do tutor.

---

### 3.4 Módulo 4 — Agenda Regionalizada e Lembretes WhatsApp (1 Clique)

1. **Planejamento por Blocos Regionais:**
   - A Dra. Andreza pode marcar blocos no calendário por região/clínica (ex.: *"Terça manhã — Clínica A (Volta Redonda)"*, *"Quinta tarde — Domiciliar (Resende)"*), ajudando a agrupar atendimentos nas 11 cidades do Sul Fluminense sem cruzar a região desnecessariamente.
2. **Tipos de Atendimento:** `first_consult` (1ª Consulta), `return_free` (Retorno no Prazo), `return_paid` (Retorno Avulso), `glycemic_curve` (Curva Glicêmica), `collection_only` (Coleta/Teste Hormonal).
3. **Central de Ações do Dia (Home / Mobile-First):**
   - **Aba "Hoje & Amanhã":** lista cronológica com endereço/clínica, nome do pet/tutor, botão **Abrir Rota (Google Maps/Waze)**, botão **Iniciar Consulta** e botão **Confirmar via WhatsApp**.
   - **Aba "Retornos Vencendo":** lista pets cuja `next_return_date` está entre hoje e os próximos 7 dias (ou já venceu e não tem agendamento futuro marcado), com 1 clique para enviar convite de retorno via `wa.me`.
   - **Aba "Fechamentos":** clínicas com atendimentos realizados ainda não conciliados no mês anterior/atual.
4. **Mensagens Prontas (`wa.me`):** templates editáveis com variáveis dinâmicas (`{tutor_nome}`, `{pet_nome}`, `{data}`, `{hora}`, `{local}`, `{preparo}`, `{link_ou_obs}`) que abrem o WhatsApp nativo no celular ou WhatsApp Web no notebook sem custo de API e sem risco de bloqueio.

---

## 4. Modelo de Dados Relacional (PostgreSQL / Drizzle ORM)

```sql
-- Enums principais
CREATE TYPE species_type AS ENUM ('dog', 'cat');
CREATE TYPE location_type AS ENUM ('clinic', 'home');
CREATE TYPE visit_type AS ENUM ('first_consult', 'return_free', 'return_paid', 'glycemic_curve', 'test_procedure');
CREATE TYPE appointment_status AS ENUM ('scheduled', 'confirmed', 'completed', 'cancelled', 'no_show');
CREATE TYPE document_type AS ENUM ('rx_simple', 'rx_compounded', 'lab_order', 'referral_report', 'payment_receipt', 'clinic_settlement_pdf');
CREATE TYPE finance_direction AS ENUM ('income', 'expense');
CREATE TYPE finance_category AS ENUM ('consult', 'travel_fee', 'package', 'room_fee', 'fuel', 'supply', 'card_fee', 'tax', 'other');
CREATE TYPE finance_status AS ENUM ('pending', 'paid', 'waived');
```

### Tabelas e Campos

| Tabela | Colunas Principais | Observações / Índices |
| :--- | :--- | :--- |
| **`users`** | `id`, `email`, `name`, `crmv`, `role` (`admin` \| `vet`), `password_hash`, `totp_secret_enc`, `totp_enabled`, `is_active`, `last_login_at`, `created_at` | Credenciais de acesso com hash nativo `Argon2id` (`node:crypto`) e segredo TOTP criptografado (`AES-256-GCM`) |
| **`sessions`** | `id`, `user_id` (FK), `token_hash`, `user_agent`, `ip_address`, `expires_at`, `last_activity_at`, `created_at` | Armazena apenas hash SHA-256 do token de sessão (TTL 12h + timeout de inatividade 2h); índices em `user_id` e `expires_at` |
| **`audit_logs`** | `id`, `user_id` (FK nullable), `action`, `entity_type`, `entity_id`, `metadata_json`, `ip_address`, `user_agent`, `created_at` | Trilha de auditoria de login, falhas, mutações e documentos; índices em `(action, created_at)` e `user_id` |
| **`settings`** | `id`, `vet_name`, `crmv`, `cpf_cnpj`, `phone`, `email`, `signature_img_url`, `cert_pfx_enc` (bytea/text), `cert_subject`, `cert_valid_until`, `default_return_days`, `wa_templates_json` | Registro único da Dra. Andreza e preferências globais |
| **`partner_clinics`** | `id`, `name`, `city`, `address`, `whatsapp`, `finance_contact`, `default_room_fee_cents`, `notes`, `is_active`, `created_at` | Valores monetários sempre em **centavos (`integer`)** para evitar erro de ponto flutuante |
| **`tutors`** | `id`, `name`, `cpf`, `phone`, `email`, `city`, `address`, `notes`, `created_at` | Índice por `phone` e `name` (busca rápida) |
| **`pets`** | `id`, `tutor_id` (FK), `referring_clinic_id` (FK nullable), `referring_vet_name`, `referring_vet_phone`, `name`, `species`, `breed`, `sex`, `neutered`, `birth_date`, `diet_notes`, `allergies`, `created_at` | Índice por `tutor_id` e `name` |
| **`schedule_blocks`** | `id`, `block_date`, `start_time`, `end_time`, `city`, `location_type`, `clinic_id` (FK nullable), `notes` | Define onde a Dra. Andreza estará alocada naquela data/turno |
| **`appointments`** | `id`, `pet_id` (FK), `location_type`, `clinic_id` (FK nullable), `city`, `address_override`, `scheduled_at`, `duration_min`, `visit_type`, `status`, `next_return_date`, `return_interval_days`, `notes`, `created_at` | Índices em `scheduled_at`, `status`, `next_return_date` |
| **`clinical_notes`** | `id`, `appointment_id` (FK unique), `pet_id` (FK), `weight_kg` (numeric), `bcs_1_9` (smallint), `mcs`, `systolic_bp`, `anamnesis_json`, `physical_exam_text`, `diagnosis_tags` (text[]), `assessment_text`, `plan_text`, `created_at`, `updated_at` | `clinical_notes` sempre reflete o atendimento; peso/PAS também geram pontos nos marcadores |
| **`lab_reports`** | `id`, `pet_id` (FK), `appointment_id` (FK nullable), `lab_name`, `exam_date`, `file_url`, `ai_raw_json`, `status` (`draft_ai` \| `verified` \| `manual`), `verified_at`, `created_at` | Guarda PDF original e JSON bruto da extração |
| **`lab_markers`** | `id`, `lab_report_id` (FK nullable), `pet_id` (FK), `marker_code`, `value_numeric` (numeric), `unit`, `measured_at`, `meta_json` (ex.: `insulin_type`, `insulin_dose_ui`, `time_label`), `created_at` | Índice composto `(pet_id, marker_code, measured_at)` para renderizar gráficos em milissegundos |
| **`prescription_templates`** | `id`, `title`, `doc_type`, `condition_tag`, `items_json`, `usage_count`, `created_at` | Presets reutilizáveis de receitas e preparos |
| **`documents`** | `id`, `doc_code` (ex.: `RX-2026-0042`, `REC-2026-0018`), `appointment_id` (FK nullable), `financial_entry_id` (FK nullable), `pet_id` (FK), `doc_type`, `title`, `payload_json`, `pdf_url`, `signed_pdf_url`, `signature_mode` (`unsigned` \| `govbr_manual` \| `icp_a1`), `signed_at`, `created_at` | Armazena snapshot imutável (`payload_json`) do que foi emitido; `financial_entry_id` vincula recibos ao pagamento |
| **`clinic_settlements`** | `id`, `clinic_id` (FK), `period_ym` (`YYYY-MM`), `total_consults_count`, `total_amount_cents`, `status` (`open` \| `sent` \| `paid`), `pdf_url`, `paid_at`, `created_at` | Unique `(clinic_id, period_ym)` |
| **`financial_entries`** | `id`, `appointment_id` (FK nullable), `clinic_id` (FK nullable), `settlement_id` (FK nullable), `direction`, `category`, `description`, `amount_cents`, `status`, `competence_date`, `due_date`, `paid_at`, `payment_method`, `created_at` | Índices em `(competence_date, direction)`, `clinic_id`, `status` |

---

## 5. Mapa de Telas e Experiência de Uso (Mobile vs. Desktop)

O layout usa exatamente a paleta da marca (`#512462` Roxo, `#F3ECF6` Lavanda, `#10B981` Esmeralda, `#FAFAFA` Fundo, `#1E293B` Texto) e funciona como **PWA instalável** na tela inicial do celular.

| Rota | Função Principal | Foco Mobile (na rua) | Foco Desktop / Tablet (consultório/casa) |
| :--- | :--- | :--- | :--- |
| `/login` | Autenticação única + TOTP (2FA) | Login biométrico/salvo no navegador | Login padrão com proteção de sessão |
| `/` | **Central do Dia** | Agenda de hoje, botão *Abrir Rota*, *WhatsApp 1 clique*, *Concluir + Lançar* | Visão do dia + alertas de retornos vencendo + resumo financeiro do mês |
| `/agenda` | Calendário regional por cidade/clínica | Lista por dia + criação rápida de encaixe | Grade semanal com blocos regionais por cidade/clínica |
| `/pacientes` | Lista e busca de **Responsáveis Legais & Pets** | Busca instantânea por nome do pet, responsável legal ou telefone | Tabela filtrável por espécie, condição ou clínica encaminhadora |
| `/pacientes/[id]` | **Prontuário Completo do Pet** | Resumo rápido: peso, última receita, alergias e exames recentes | Abas: *Consultas (SOAP)* · *Exames & IA* · *Gráficos & Curva* · *Documentos* · *Calculadoras* |
| `/atendimentos/[id]` | Tela da Consulta Ativa | Preenchimento rápido de peso/ECC, conclusão, cobrança e **geração de recibo** | SOAP completo + emissão de Receita/Exame/Contra-referência/Recibo sem sair da tela |
| `/financeiro` | DRE, Contas a Receber e Custos | Lançar despesa avulsa (combustível/insumo), dar baixa em Pix e **enviar recibo** | DRE mensal, filtros de competência, receitas vs. custos volantes e **emissão de recibos** |
| `/clinicas` | Clínicas Parceiras & **Fechamento Mensal** | Contato rápido da recepção/endereço | Cadastro de taxas de sala + geração de extrato mensal PDF/WhatsApp |
| `/modelos` | Presets de Receitas, Exames e Mensagens *(Entregue)* | Visualização e edição rápida | CRUD de presets clínicos (`rx_simple`, `rx_compounded`, `lab_order`) + edição dos textos WhatsApp (`wa_templates_json`) |
| `/config` | Perfil, CRMV, Assinatura & Segurança *(Entregue)* | Acesso compacto no cabeçalho | Dados do timbrado PDF (`vet_name`, `crmv`, `cpf_cnpj`), status de assinatura digital (Gov.br / A3 / A1) e configuração 2FA (TOTP) |

---

## 6. Arquitetura Técnica, Infraestrutura e Custos

### 6.1 Stack Recomendada
- **Monólito Full-Stack em TypeScript:** **Next.js (App Router)** + **Tailwind CSS v4** (reaproveitando os mesmos tokens visuais da landing page).
- **ORM & Banco:** **Drizzle ORM** + **PostgreSQL 16** (100% compatível com Postgres em Docker na VPS ou gerenciado no Supabase/Neon).
- **Geração de PDFs:** **`@react-pdf/renderer`** — gera PDFs A4 leves em Node.js puro (~50–150 ms por PDF), sem precisar subir navegador Chromium em memória na VPS.
- **Assinatura Digital PAdES (para e-CPF A1 `.pfx`):** biblioteca de assinatura PAdES em Node (`node-signpdf` / `signpdf` + `node-forge` para leitura segura do `.pfx` descriptografado em memória).
- **Extração de Exames por IA:** **Gemini API (`gemini-2.5-flash`)** com envio do PDF/imagem + Structured Outputs (`responseSchema` JSON).
- **Armazenamento de Arquivos:** abstração `StorageProvider` suportando **disco local na VPS** (`/data/uploads`) ou **S3 / Cloudflare R2** via variável de ambiente.

### 6.2 Opção A — VPS Básica Única (Landing Page + Sistema no Mesmo Custo)

Uma única VPS de **2 vCPU / 2 GB RAM** (ex.: Hetzner, Contabo, DigitalOcean ou provedor BR) roda tudo com folga via `Docker Compose`:

```text
                       Internet (HTTPS automático via Let's Encrypt)
                                         │
                                    [ Caddy ]
                       ┌─────────────────┴─────────────────┐
         seudominio.com.br                       app.seudominio.com.br
         (Estático: index.html                    (Reverse Proxy -> :3000)
          + assets/img/*)                                  │
                                                    [ Next.js App ]
                                                ┌──────────┴──────────┐
                                         [ PostgreSQL 16 ]     [ Volume /data ]
                                                                (PDFs + Backups)
```

- **Por que Caddy?** Renova certificados SSL automaticamente, serve `index.html` com gzip/brotli em milissegundos e faz proxy reverso para o Next.js em menos de 15 linhas de `Caddyfile`.
- **Backup automatizado:** cron diário às 03:00 executando `pg_dump` + sincronização dos PDFs com `restic` (criptografado) para um bucket gratuito/barato externo (ex.: Cloudflare R2 ou Backblaze B2).

### 6.3 Opção B — Free Tier (~R$ 0/mês)

Caso queira começar sem custo fixo mensal de servidor antes de migrar para VPS:
- **Landing Page (`index.html`):** GitHub Pages ou Cloudflare Pages (grátis).
- **Sistema Next.js:** Vercel Hobby ou Cloudflare Workers/Pages (grátis).
- **PostgreSQL:** Neon ou Supabase Free Tier (500 MB — suficiente para milhares de prontuários de texto).
- **Storage de PDFs:** Cloudflare R2 Free Tier (10 GB/mês grátis).
- **Portabilidade:** como o código usa Drizzle + Postgres padrão + `StorageProvider` abstrato, mover do Free Tier para a VPS (ou vice-versa) exige apenas ajustar variáveis de ambiente e restaurar o dump do banco.

### 6.4 Estimativa Realista de Custos

| Item | Cenário A: VPS Única | Cenário B: Free Tier |
| :--- | :--- | :--- |
| **Hospedagem (Landing + Sistema + Banco)** | ~R$ 30 a R$ 55/mês | R$ 0/mês (limites do plano gratuito) |
| **Domínio `.com.br`** | ~R$ 40/ano | ~R$ 40/ano |
| **Leitura de exames (Gemini API)** | ~R$ 1 a R$ 10/mês (pago por uso; ~100–300 PDFs/mês custam centavos de dólar) | ~R$ 0 a R$ 10/mês |
| **Backup externo criptografado (R2/B2)** | R$ 0 (dentro dos 10 GB grátis do R2) | Incluso no R2 |
| **Certificado Digital e-CPF A1 (quando adquirir)** | ~R$ 120 a R$ 200/ano | ~R$ 120 a R$ 200/ano |

---

## 7. Segurança, LGPD e Boas Práticas Clínicas

1. **Controle de Acesso:** sessão HTTP-only assinada + senha forte com `Argon2id` + **2FA (TOTP via app autenticador)** obrigatório para acessar configurações de certificado e exportar dados.
2. **Proteção do Certificado e-CPF A1 (`.pfx`):**
   - O arquivo `.pfx` nunca fica exposto em pasta pública; é armazenado criptografado (`AES-256-GCM`) com chave mestra em variável de ambiente.
   - A senha/PIN do certificado **nunca é gravada no banco de dados** — a Dra. Andreza informa o PIN na interface ao assinar (ou mantém desbloqueado por no máximo 15 minutos na memória da sessão), preservando a exigência legal de controle exclusivo do signatário.
3. **LGPD e Sigilo Veterinário:**
   - Dados de tutores e prontuários trafegam apenas em TLS/HTTPS; PDFs são servidos por rotas autenticadas com verificação de sessão (nunca URLs públicas previsíveis).
   - Termo de ciência/privacidade simples para o tutor na captação/agendamento e política de retenção mínima de prontuários conforme resoluções do CFMV.
4. **Confiabilidade da IA:** todo dado extraído por IA recebe flag `draft_ai`, exibe aviso visual de conferência e só alimenta gráficos/contra-referências após confirmação explícita da médica veterinária.

---

## 8. Roadmap Sugerido de Implementação (MVP v1)

- **Sprint 1 — Base, Auth, Clínicas, Tutores e Pets *(Concluída)*:** setup Next.js 15 + Drizzle + Postgres 16 + Caddy/Docker (`app/`); autenticação com `Argon2id` nativo + TOTP 2FA + `AES-256-GCM` + rate limiting + sessões `HttpOnly` + `audit_logs`; APIs REST com `requireSession()` e Zod (`/api/health`, `/api/auth/*`, `/api/dashboard/summary`, `/api/clinics*`, `/api/tutors*`, `/api/pets*`); UI responsiva mobile-first + desktop (`/login`, `/`, `/clinicas`, `/pacientes`, `/pacientes/[id]`); suíte de 46 testes Vitest + build validados.
- **Sprint 2 — Agenda Regional & Financeiro Volante *(Concluída)*:** blocos regionais por cidade/clínica, fluxo de agendamento e conclusão atômica (`POST /api/appointments/[id]/complete`) com regra inegociável de `room_fee` independente mesmo em `return_free`, deslocamento/combustível/insumos em domicílio, radar de retornos (`/api/returns/due`), DRE simples (`/api/finance/entries`), Fechamento Mensal por Clínica (`/api/finance/settlements` + extrato HTML timbrado `/statement`), telas `/agenda` e `/financeiro` e Central do Dia evoluída; convenção CRMV **Responsável Legal** aplicada em toda a UI/APIs e suíte completa de testes + build validados.
- **Sprint 3 — Prontuário Endocrino, Exames com IA & Gráficos *(Concluída)*:** domínio clínico (`src/lib/clinical-domain.ts`) com os 17 marcadores padronizados, calculadoras (`UI/kg`, `mg/kg`, `RER`/`MER`) e resumo de curva glicêmica; storage privado seguro (`src/lib/storage/private-files.ts`, fora de `public/`, magic bytes reais, limite 10 MB e anti *path traversal*); extração de laudos por IA (`@google/genai`, `gemini-2.5-flash`, `responseSchema` JSON estrito sem dados pessoais do responsável legal) com revisão humana obrigatória (`draft_ai` → `/verify` → `verified_at`); APIs protegidas (`/api/pets/[id]/clinical-notes`, `/api/pets/[id]/lab-reports`, `/api/lab-reports/[reportId]/extract|verify|file`, `/api/pets/[id]/markers`, `/api/markers/[markerId]`); abas SOAP, Exames & IA (revisão lado a lado) e Gráficos & Curva Glicêmica SVG + Calculadoras em `/pacientes/[id]` e atalho na `/agenda`; 99/99 testes Vitest + build validados.
- **Sprint 4 — Gerador de PDFs Timbrados, WhatsApp 1 Clique & Polimento Mobile/PWA *(Concluída)*:** motor de PDF A4 em Node puro com `@react-pdf/renderer` (`serverExternalPackages` no Next.js 15, fontes Helvetica nativas e brasão SVG vetorial), layout timbrado único (`PdfLetterheadLayout.tsx`) com espaço reservado para carimbo PAdES e código sequencial (`RX-YYYY-NNNN`, `EX-YYYY-NNNN`, `CR-YYYY-NNNN`, `REC-YYYY-NNNN`, `EXT-YYYY-NNNN`); regras documentais em `src/lib/documents-domain.ts` (cálculo automático de manipulação com margem extra, quadro automático de preparo para Dexametasona/ACTH-Trilostano/Curva/Jejum e valor monetário por extenso `centsToBrlInWords`); storage privado seguro fora de `public/` (`documents/{petId}/...`) com verificação de magic bytes `%PDF-` e envio opcional da versão assinada (`govbr_manual` / `icp_a1`); APIs protegidas (`requireSession()` + Zod + `audit_logs`) em `/api/pets/[id]/documents`, `/api/pets/[id]/referral-draft`, `/api/documents/[docId]`, `/api/documents/[docId]/pdf`, `/api/documents/[docId]/signed-pdf`, `/api/finance/entries/[id]/receipt`, `/api/finance/settlements/[id]/pdf`, `/api/templates*`, `/api/settings` (sem expor `certPfxEnc`/`totpSecretEnc`) e `/api/auth/totp`; aba **Documentos** completa no prontuário (`/pacientes/[id]`), **Recibo PDF** e **Extrato PDF (A4)** em `/financeiro`, novas telas `/modelos` (7 presets endócrinos seedados + editor WhatsApp) e `/config` (perfil/timbrado + ativação TOTP 2FA), além de ícones PWA (`icon-192.png`, `icon-512.png`, `icon.svg`); **20/20 suítes Vitest (127/127 testes)**, **31/31 testes na raiz**, `typecheck`, `lint`, `next build` e smoke test ponta a ponta no `localhost:3000` aprovados.
- **Módulo Assinatura Digital PAdES 1 Clique — e-CPF A1 *(Concluído)*:** motor criptográfico em `src/lib/pdf/pades-signer.ts` (`@signpdf/signpdf`, `@signpdf/signer-p12`, `@signpdf/placeholder-pdf-lib`, `pdf-lib`, `node-forge` em `serverExternalPackages`) com validação PKCS#12 (`inspectPfxCertificate`, checagem de chave privada correspondente e expiração), carimbo visual esmeralda sobrepondo o bloco PAdES reservado no rodapé da última página e assinatura PKCS#7 detached / SHA-256 (`useObjectStreams: false`, `signatureLength: 16384`); APIs protegidas `POST/DELETE /api/settings/certificate` (arquivo `.pfx`/`.p12` <= 512 KB criptografado com `AES-256-GCM` em `settings.cert_pfx_enc`, **PIN nunca salvo em banco ou logs**) e `POST /api/documents/[docId]/sign-a1` (auditoria `document.signed_icp_a1` com `sha256Hex`, atualização para `signature_mode = 'icp_a1'`); gerenciamento completo do `.pfx` em `/config` (status, alerta de vencimento < 30 dias, substituição e remoção) e botão **"Assinar ICP-Brasil"** (com modal de PIN e atalho direto para `validar.iti.gov.br`) em `DocumentsTab.tsx`, mantendo **"Anexar Assinado"** como fallback manual. Validado em produção no **`validar.iti.gov.br`** como Assinatura Eletrônica Qualificada (ICP-Brasil).
- **Identidade Editorial dos PDFs & Cadastro MAPA *(Concluído)*:** migration versionada `0001_swift_butterfly.sql` adicionando `settings.mapa_registration` (padrão `MV00480272022`), campo editável **Cadastro MAPA (SIPEAGRO)** em `/config` e propagação em `GET/PATCH /api/settings` e `audit_logs`; ativos PNG transparentes embutidos em `src/lib/pdf/brand-logo-data.ts` (logo oficial roxa `#512462` e marca d'água sutil `6%` alpha); novo layout **Clássico Editorial** em `PdfLetterheadLayout.tsx`, `render-documents.tsx` e `render-settlement.tsx` (filete duplo, logo centralizada, `Times-Bold`, `Médica Veterinária · CRMV-RJ Nº 17386 · Cadastro MAPA: MV00480272022` sem menção a especialidade nos PDFs, laudo de contra-referência intitulado *Veterinária*, e rodapé *Atendimento Veterinário Volante*); carimbo visual PAdES realinhado (`x=36, y=33.5, w=pageWidth-72, h=40.5`) exibindo `MAPA: MV00480272022`; proteção de `/modelos` e `/config` reforçada no `src/middleware.ts`.
- **Termos de Consentimento & Atestados Oficiais CRMV-RJ (Resolução CFMV nº 1.321/2020) *(Concluído)*:** migration versionada `0002_minor_skullbuster.sql` adicionando `'consent_term'` ao enum `document_type` (prefixo `TRM-YYYY-NNNN`); catálogo oficial em `src/lib/cfmv-terms.ts` com os **12 modelos oficiais** disponibilizados pelo CRMV-RJ (`https://www.crmvrj.org.br/downloads/`): 10 TCLEs/Termos de Esclarecimento (Exames — Anexo III, Procedimento Terapêutico de Risco — Anexo IV, Retirada de Corpo em Óbito — Anexo V, Procedimento Cirúrgico — Anexo VI, Procedimentos Anestésicos — Anexo VII, Internação e Tratamento — Anexo VIII, Eutanásia — Anexo IX, Retirada Sem Alta Médica — Anexo X, Necropsia — Anexo XI, Doação para Ensino e Pesquisa — Anexo XII) e 2 Atestados Oficiais (Atestado Sanitário — Anexo I e Atestado de Óbito — Anexo II); validação Zod em `createConsentTermSchema` (`documents.ts`) e normalização server-side em `documents/_lib.ts`; renderização A4 em `render-documents.tsx` com identificação complementar CFMV (`serviceLocation`, `petAgeOrBirth`, `petCoatColor`, `petMicrochip`, `guardianRg`, `guardianAddress`), bloco formal de assinatura do **Responsável Legal** (+ **Testemunha** opcional), opção de emissão em **2 vias** (`1ª Via — Prontuário / Médica Veterinária` + `2ª Via — Responsável Legal`, em 2 páginas exatas com `metaStrip` fixo) e compatibilidade total com assinatura **ICP-Brasil / PAdES** em 1 clique; novo modal `ConsentTermModal.tsx` integrado ao botão **Termos CRMV-RJ** em `DocumentsTab.tsx` (grade 3×2).
- **Pré-preenchimento Inteligente dos Termos CRMV-RJ *(Concluído)*:** endpoint autenticado `GET /api/pets/[id]/term-draft` puxando automaticamente do prontuário o último Pedido de Exames (`EX-...`) para o *TCLE de Exames*, última receita/conduta SOAP para *TCLE Terapêutico de Risco*, última avaliação clínica para internação/anestesia/cirurgia, alergias/peso em observações, local/cidade do último agendamento e idade calculada (`formatPetAgeFromBirthDate`), além de textos-base prontos (`defaultProcedureText`) nos 12 modelos para emissão em 1 clique.
- **PIN Rápido de Assinatura ICP-Brasil — Cofre em Dupla Camada *(Concluído)*:** migration versionada `0003_previous_piledriver.sql` adicionando `settings.cert_pin_envelope_enc` (`hasQuickPin` no `SettingsDTO`, nunca expondo o envelope); utilitário criptográfico `src/lib/security/pin-vault.ts` que deriva chave 256-bit via `Argon2id` nativo do Node 24 (`m=65536, t=3, p=1` + salt 16 bytes), cifra a senha longa do `.pfx` com `AES-256-GCM` interno e envolve externamente com `APP_ENCRYPTION_KEY` (`encryptSecret`); **o PIN rápido nunca é salvo em banco ou logs** e sequências óbvias/repetidas são rejeitadas; endpoints protegidos `POST/DELETE /api/settings/certificate/pin` (valida senha original contra `.pfx` salvo sem reenviar arquivo, limpa automaticamente ao trocar/remover o `.pfx`) e `POST /api/documents/[docId]/sign-a1` (destranca via PIN rápido ou aceita senha completa do `.pfx` como fallback), ambos protegidos por **rate limit dedicado (5 tentativas incorretas / 15 min)** e `audit_logs`; interface em `/config` (*PIN Rápido de Assinatura*) e modal adaptado em `DocumentsTab.tsx`.

---

## 9. Evoluções Pós-Migração VetSmart — Onda 1 + Onda 2 (21/12/2026)

### 9.1 Origem e Diagnóstico Base
Após a migração integral de 5 anos de histórico real do VetSmart Prontuário para produção (`docs/analise-vetsmart-e-melhorias.md`), consolidando **65 Responsáveis Legais**, **76 pacientes** (70 caninos e 6 felinos, sendo 1 com registro de óbito), **41 consultas + SOAP**, **147 marcadores de peso** e **378 documentos A4 timbrados** (329 receitas simples — 290 comuns e 39 de controle especial —, 34 pedidos de exames e 15 encaminhamentos), foram priorizadas e entregues as melhorias de **Onda 1 + Onda 2** com foco direto na rotina volante da Médica Veterinária Andreza Moreira.

### 9.2 Regras de Negócio Incorporadas
1. **Status de Óbito do Paciente (`deceasedAt`) e Pausa de Lembretes:**
   - A listagem de pacientes aceita o filtro `status` (`active` por padrão, `deceased` ou `all`), mantendo a operação diária focada nos pacientes ativos.
   - Pacientes com `deceasedAt` preenchido exibem badge discreto de **Óbito** e são **automaticamente excluídos** da fila de retornos (`getDueReturns()`), evitando o envio acidental de lembretes automáticos via WhatsApp ao Responsável Legal.
2. **Registro Rápido de Peso (`WEIGHT`):**
   - Ação rápida no topo do prontuário permite registrar pesagens avulsas (peso em `kg`, ECC 1–9 opcional, data e observação), refletindo o 2º tipo de registro mais frequente no histórico (25,7% das entradas). Grava diretamente em `lab_markers` (`marker_code = 'WEIGHT'`) e atualiza o gráfico evolutivo imediatamente.
3. **Alertas Gentis de Cadastro Incompleto (`getTutorMissingFields`):**
   - Detecta telefone ausente, placeholder (`"Não informado"`, `"sem telefone"`, `"pendente"`) ou com menos de 8 dígitos (`missingPhone`), bem como CPF ausente ou com menos de 11 dígitos (`missingCpf`), expondo `hasMissing`.
   - Exibe alerta discreto com atalho para completar o cadastro do Responsável Legal, **sem quebrar** fluxos ou links de WhatsApp quando o telefone ainda não está cadastrado.
4. **Busca Global Rápida (`Ctrl+K`):**
   - Atalho de teclado (`Ctrl+K` no desktop) e ícone de lupa no mobile consultam simultaneamente pacientes (nome, raça, nome do Responsável Legal) e Responsáveis Legais (nome, telefone, CPF, cidade) com limite controlado (`8` resultados por grupo).
   - Consultas com menos de 2 caracteres retornam listas vazias imediatamente sem acionar o banco.
5. **Biblioteca de Blocos de Orientação Clínica (`guidance_blocks`):**
   - Permite anexar orientações extensas e recorrentes em 1 clique no rodapé de `rx_simple` e `rx_compounded` (até 10 blocos por documento, `bodyText` até `8.000` chars).
   - Populada automaticamente de forma idempotente (protegida por `pg_advisory_xact_lock`) com os **6 presets padrão**:
     1. *Protocolo de Insulinoterapia (Aplicação e Armazenamento)*
     2. *Sinais de Alerta — Hipoglicemia e Hiperglicemia*
     3. *Monitoramento e Sinais de Alerta — Trilostano (HAC)*
     4. *Administração de Levotiroxina Sódica*
     5. *Política de Acompanhamento via WhatsApp (48h)*
     6. *Responsabilidades do Responsável Legal no Tratamento*
6. **Modo Receita Mista e Texto Livre Amplo (`rx_simple`):**
   - Cada item estruturado aceita a tag opcional `origin`: **`veterinary`** (*Uso Veterinário*), **`human_pharmacy`** (*Farmácia Humana*) ou **`compounded`** (*Manipulado*), permitindo combinar os três tipos na mesma folha A4.
   - Suporte a `freeTextBody` (até `12.000` caracteres) e `generalNotes` ampliado (até `8.000` caracteres) tanto em `rx_simple` quanto em `rx_compounded`.
   - Regra de validação no `createDocumentSchema`: `rx_simple` exige ao menos **1 item estruturado OU `freeTextBody` preenchido** (rejeita quando ambos estiverem vazios/em branco).
7. **Badge Visual `Controle Especial` (`isControlledRxDocument`):**
   - Identifica os **39 documentos legados** (e novos registros equivalentes) do tipo `rx_simple` que contenham *"Controle Especial"* (case-insensitive) no título ou no conteúdo serializado (`payloadJson`), exibindo selo visual destacado sem quebrar o tipo de documento no banco (preparando a evolução da Fase 3 com SIPEAGRO/SNCR).
8. **Modo Carta de Encaminhamento para Especialista (`referral_report`):**
   - O tipo `referral_report` passa a aceitar os campos opcionais `reportMode` (`counter_referral` \| `specialist_referral`) e `targetSpecialty`, preservando **100% de retrocompatibilidade** com registros legados sem `reportMode`.
   - Catálogo `REFERRAL_SPECIALTY_PRESETS` com **6 especialidades** (sem menção visível ao termo proibido nem a *Endocrinologia* nos rótulos/motivos padrão): **Cardiologia** (`cardiology`), **Nefrologia** (`nephrology`), **Dermatologia** (`dermatology`), **Gastroenterologia** (`gastroenterology`), **Internação / Urgência** (`hospitalization`) e **Outra Especialidade** (`other`).

### 9.3 Modelo de Dados e Migration `0004_outgoing_stephen_strange.sql`
- **Coluna e índice em `pets`:**
  - `deceased_at date` (nullable)
  - `pets_deceased_at_idx` em `("deceased_at")`
  - **Backfill idempotente:** atualiza registros com `deceased_at IS NULL` cujo nome contenha `(Óbito)`/`(Obito)`, definindo `deceased_at = CURRENT_DATE` e removendo o sufixo textual do campo `name`.
- **Nova tabela `guidance_blocks`:**
  - Colunas: `id` (`uuid` PK), `title` (`text` not null), `category_tag` (`text` nullable), `body_text` (`text` not null), `is_default` (`boolean` default `false`), `usage_count` (`integer` default `0`), `created_at` e `updated_at` (`timestamptz` default `now()`).
  - Índice: `guidance_blocks_category_idx` em `("category_tag")`.

### 9.4 Rotas de API, Segurança e LGPD
| Método e Rota | Finalidade | Controles de Segurança |
| :--- | :--- | :--- |
| `GET /api/search?q=` | Busca global de pacientes e Responsáveis Legais (máx. 8 por grupo) | `requireSession()`, limite de `100` chars, sanitização com `escapeLikePattern()` e queries parametrizadas Drizzle |
| `GET /api/guidance-blocks` | Lista blocos de orientação (filtros `category` e `search`) + seed idempotente dos 6 padrões | `requireSession()`, `escapeLikePattern()`, lock transacional `pg_advisory_xact_lock` no seed |
| `POST /api/guidance-blocks` | Cria novo bloco de orientação clínica | `requireSession()`, validação `createGuidanceBlockSchema` (Zod), gravação em `audit_logs` (`guidance_block.created`) |
| `PATCH /api/guidance-blocks/[id]` | Atualiza bloco existente | `requireSession()`, `uuidParamSchema` + `updateGuidanceBlockSchema` (Zod), `404` se inexistente, `audit_logs` (`guidance_block.updated`) |
| `DELETE /api/guidance-blocks/[id]` | Remove bloco de orientação | `requireSession()`, `uuidParamSchema` (Zod), `404` se inexistente, `audit_logs` (`guidance_block.deleted`) |

- **Retrocompatibilidade:** `payload_json` de documentos anteriores à Onda 2 (sem `origin`, `freeTextBody`, `attachedGuidanceBlocks` ou `reportMode`) continua válido na renderização de PDFs e listagens.
- **LGPD:** nenhum dado pessoal é exposto em rotas públicas; a busca global exige sessão autenticada `HttpOnly` e todas as mutações administrativas de blocos são auditadas em `audit_logs`.

### 9.5 Estratégia de Testes
- **`src/lib/__tests__/documents-domain.test.ts`:** cobre `isControlledRxDocument`, `getTutorMissingFields`, `REFERRAL_SPECIALTY_PRESETS`, `RX_ITEM_ORIGIN_LABELS`, validações Zod de receitas mistas/texto livre/blocos/encaminhamento especialista e retrocompatibilidade, `petListQuerySchema` (`status`), `updatePetSchema` (`deceasedAt`), `createGuidanceBlockSchema` e `updateGuidanceBlockSchema`.
- **`src/lib/__tests__/pdf-generator.test.ts`:** valida geração real de buffers `%PDF-` e contagem de páginas (`PDFDocument.load(...).getPageCount()`) para receita mista com origens + texto livre + blocos longos (confirmando quebra multipágina), receita manipulada com blocos anexados e carta de encaminhamento especialista (`cardiology`).
- **`tests/onda12-guards.test.ts`:** confirma retorno HTTP **`401`** sem sessão (`requireSession() === null`) em `GET /api/search`, `GET /api/guidance-blocks`, `POST /api/guidance-blocks`, `PATCH /api/guidance-blocks/[id]` e `DELETE /api/guidance-blocks/[id]`.

---

## 10. Onda 3 & Saneamento Pós-Migração VetSmart (21/12/2026)

### 10.1 Auditoria Real da VPS (Baseline Pré-Saneamento)
A verificação direta no banco de produção após a carga inicial do histórico VetSmart identificou quatro pontos objetivos que motivaram a Onda 3 e o saneamento estruturado:
- **`pets.diet_notes` em 76 pacientes:** continha metadados estruturados concatenados em texto livre (`Porte:`, `Temperamento:`, `Doenças Crônicas:`, `Observações Internas:`, `Outras Informações:`, `[VetSmart ID: ...]` e `[Registro VetSmart: ...]`).
- **15 documentos `referral_report` sem `reportMode`:** cartas legadas de encaminhamento precisavam ser classificadas como `specialist_referral` com `targetSpecialty` explícito e PDF regenerado.
- **`0` registros em `guidance_blocks`:** a tabela da Onda 2 ainda não havia recebido o seed idempotente dos 6 blocos padrão na base auditada.
- **`GEMINI_API_KEY` configurada com `gemini-2.5-flash`:** ambiente já apto para habilitar o resumo clínico anonimizado por inteligência artificial com revisão humana obrigatória.

### 10.2 Schema & Migration `0005_acoustic_punisher.sql`
- **Novo enum:** `pet_attachment_category` (`'imaging_report'`, `'clinical_photo'`, `'other'`).
- **Nova tabela `pet_attachments`:**
  - Colunas: `id` (`uuid` PK), `pet_id` (`uuid` FK → `pets.id` com `ON DELETE CASCADE`), `category` (`pet_attachment_category`, default `'other'`), `title` (`text` not null), `notes` (`text` nullable), `file_url` (`text` not null — chave relativa em storage privado fora de `public/`), `mime_type` (`text` not null), `size_bytes` (`integer` not null), `captured_at` (`date` nullable), `created_at` (`timestamptz` default `now()`).
  - Índice: `pet_attachments_pet_id_created_at_idx` em `("pet_id", "created_at")`.
- **Novas colunas em `tutors`:** `rg` (`text` nullable) e `birth_date` (`date` nullable), ampliando a identificação do **Responsável Legal** quando necessário para termos/atestados.
- **6 novas colunas em `pets`:** `chronic_conditions` (`text`), `internal_notes` (`text`), `size` (`text`), `temperament` (`text`), `health_plan_name` (`text`) e `health_plan_number` (`text`).

### 10.3 Saneamento Idempotente Pós-Migração
- **Helpers puros (`app/src/lib/vetsmart-migration-cleanup.ts`):**
  - `parseVetSmartDietNotes`: extrai de forma estritamente idempotente (`changed: false` na segunda execução) `Porte`, `Temperamento`, `Doenças Crônicas`, `Observações Internas`, `Outras Informações`, `[VetSmart ID: ...]` e `[Registro VetSmart: ...]`; **nunca sobrescreve** colunas já preenchidas (divergências são preservadas em `internalNotes`); mantém linhas desconhecidas/reais de dieta em `dietNotes` e zera `dietNotes` para `null` quando nada alimentar restar.
  - `classifyVetSmartReferralSpecialty`: classifica encaminhamentos em `cardiology`, `gastroenterology`, `dermatology`, `nephrology`, `hospitalization` (*internação/urgência/emergência*) ou fallback `other`, normalizando acentos e priorizando `title` sobre `reason`.
- **Script operacional (`app/src/db/normalize-vetsmart-migrated.ts`):**
  1. Percorre pacientes com `diet_notes IS NOT NULL` e aplica `parseVetSmartDietNotes` sem perda de dados.
  2. Atualiza documentos `referral_report` não assinados (`signature_mode = 'unsigned'`) sem `reportMode`, definindo `reportMode = 'specialist_referral'`, `targetSpecialty` classificado e regenerando o PDF A4 de forma atômica (`.tmp` + `rename`).
  3. Executa `ensureDefaultGuidanceBlocks(db)` para garantir os 6 blocos padrão de orientação.
  4. Registra evento agregado em `audit_logs` (`vetsmart.onda3_normalized`) com **zero PII**.

### 10.4 Novas Rotas de API, Regras de Negócio, Segurança e LGPD
| Método e Rota | Finalidade | Controles de Segurança / LGPD |
| :--- | :--- | :--- |
| `GET /api/pets/[id]/timeline` | Linha do tempo unificada do paciente (`appointment`, `document`, `lab_report`, `weight`, `attachment`), com filtro opcional `?type=` | `requireSession()`, `uuidParamSchema` + Zod no filtro `type`, `404` se paciente inexistente |
| `POST /api/pets/[id]/clinical-summary` | Resumo clínico executivo via Gemini (`gemini-2.5-flash`) apoiando revisão pré-retorno | `requireSession()`, allowlist estrita de atributos clínicos (**nunca** envia nome do pet, dados do **Responsável Legal**, `internalNotes` ou laudos em `draft_ai`), `redactPotentialPii` em profundidade, retorno estruturado com `HUMAN_REVIEW_SUMMARY_DISCLAIMER` obrigatório (nunca gravado automaticamente em prontuário/PDF) e `audit_logs` (`pet.clinical_summary_generated`) |
| `GET /api/pets/[id]/attachments` | Lista anexos clínicos do paciente (filtro opcional `?category=`) | `requireSession()`, `uuidParamSchema` + Zod em `category`, `404` se paciente inexistente |
| `POST /api/pets/[id]/attachments` | Upload multipart de anexo (`imaging_report`, `clinical_photo`, `other`) até 10 MB | `requireSession()`, `createPetAttachmentMetaSchema`, validação real de **magic bytes** (`%PDF-`, PNG, JPEG, WEBP) via `savePrivateAttachmentFile`, armazenamento fora de `public/` em `attachments/<petId>/<uuid>.<ext>`, rollback de arquivo em falha de banco e `audit_logs` (`pet_attachment.uploaded`) |
| `GET /api/attachments/[id]/file` | Entrega autenticada do arquivo privado (inline) | `requireSession()`, `uuidParamSchema`, proteção contra *path traversal*, leitura com revalidação de magic bytes, cabeçalhos `X-Content-Type-Options: nosniff` e `Cache-Control: private, no-store` |
| `DELETE /api/attachments/[id]` | Exclui metadados e arquivo físico do anexo | `requireSession()`, `uuidParamSchema`, `404` se inexistente, remoção segura ignorando `ENOENT` e `audit_logs` (`pet_attachment.deleted`) |

- **Garantia estrita de privacidade em PDFs e IA:** `pets.internal_notes` (`internalNotes`) e `tutors.notes` são campos estritamente privados — nunca são carregados em `PdfPatientHeaderInfo` / `PdfLegalGuardianHeaderInfo`, nunca são referenciados nos renderizadores de PDF e nunca entram nos prompts enviados à IA.
- **Terminologia CFMV:** todas as telas, mensagens, resumos e documentos voltados à usuária final utilizam **Responsável Legal** / **Responsáveis Legais**.

### 10.5 Estratégia de Testes (`app/tests/onda3-features.test.ts`)
- **Guards `401`:** confirma bloqueio sem sessão nas 6 rotas da Onda 3 (`timeline`, `clinical-summary`, `GET/POST attachments`, `DELETE /api/attachments/[id]`, `GET /api/attachments/[id]/file`).
- **Helpers VetSmart:** valida extração completa de `parseVetSmartDietNotes`, preservação de dieta real, não sobrescrita de campos já populados, idempotência (`changed: false`) e classificação sem acentos / prioridade de `title` em `classifyVetSmartReferralSpecialty`.
- **Anonimização & Revisão Humana (IA):** valida `redactPotentialPii` (CPF, e-mail, telefones), ausência de vazamento no prompt de `buildAnonymizedSummaryPrompt` e resposta estruturada com `HUMAN_REVIEW_SUMMARY_DISCLAIMER` via `customClient` injetado.
- **Exclusão de Notas Internas em PDFs:** verifica estaticamente os módulos de PDF/contexto e inspeciona buffers gerados de `rx_simple` e `referral_report` (incluindo descompressão `FlateDecode` via `zlib.inflateSync`) para confirmar ausência total de marcadores secretos.
- **Storage Privado de Anexos:** valida gravação de `%PDF-1.4` e PNG em diretório temporário sob `attachments/<petId>/<uuid>.<ext>`, rejeição de magic bytes inválidos e *path traversal* (`../etc`), e exclusão tolerante a arquivo inexistente.

---

## 11. Receita de Controle Especial (`rx_controlled`) & Correção Estrutural de Paginação dos PDFs (21/12/2026)

### 11.1 Diagnóstico Real dos PDFs Migrados & Correção Estrutural de Paginação
A auditoria sobre o acervo real de documentos migrados do VetSmart identificou conteúdos extensos que excediam a área útil de uma única página A4 no `@react-pdf/renderer`, disparando o aviso `can't wrap between pages` quando encapsulados por blocos com `wrap={false}`:
- **`CR-2025-0007`** com **10.178 caracteres** e **`CR-2025-0008`** com **10.171 caracteres** em achados clínicos;
- **5 cartas de encaminhamento/contra-referência** acima de **3.500 caracteres**;
- **44 receitas** contendo itens individuais acima de **1.200 caracteres**;
- **1 pedido de exames** com **34 exames customizados** além dos exames catalogados e múltiplos blocos de preparo.

**Correções estruturais aplicadas:**
1. **Quebra natural multipágina em `app/src/lib/pdf/render-documents.tsx`:** remoção de `wrap={false}` em todos os blocos de altura variável (itens de prescrição, fórmulas, observações, achados clínicos, resumos laboratoriais, exames customizados, blocos de preparo e blocos de orientação ao **Responsável Legal**), mantendo `wrap={false}` apenas em cabeçalhos curtos, faixas compactas de metadados, assinaturas e quadros fixos de preenchimento.
2. **Cabeçalho contextual via `docTypeLabelOverride` em `PdfLetterheadLayout.tsx`:** permite exibir rótulos específicos no timbre A4 sem alterar o `docType` persistido (ex.: *"Carta de Encaminhamento Veterinário"* para `referral_report` em modo `specialist_referral` e *"Receituário de Controle Especial"* para `rx_controlled`).
3. **Regeneração idempotente e segura (`app/src/db/regenerate-unsigned-pdfs.ts`):** re-renderiza todos os documentos não assinados (`signature_mode != 'icp_a1'`) em gravação atômica (`.tmp` + `rename`), capturando e contabilizando qualquer ocorrência de `can't wrap between pages` em `console.warn`/`console.error`.

### 11.2 Receita de Controle Especial (`rx_controlled`)
- **Schema & Migration `app/drizzle/0006_spicy_layla_miller.sql`:**
  - `ALTER TYPE "public"."document_type" ADD VALUE 'rx_controlled' BEFORE 'lab_order';`
  - Prefixo de código do documento: **`CE`** (ex.: `CE-2026-0001`).
- **Enquadramentos regulatórios (`RX_CONTROLLED_CATEGORY_META`):**
  1. **`mapa_compounded` — Manipulado Veterinário Controlado (Portaria MAPA nº 837/2025):**
     - **3 vias obrigatórias por padrão** (*1ª Via — Retenção da Farmácia*, *2ª Via — Responsável Legal*, *3ª Via — Prontuário / Médica Veterinária*).
     - **Numeração sequencial própria** gerada por `formatControlledRxNumber` no padrão `CadastroMAPA-Seq-Ano` (ex.: `MV00480272022-0001-2026`, com normalização de espaços/símbolos e fallback `CRMV17386-Seq-Ano` quando ausente).
     - **Opção de uso contínuo:** altera validade exibida para **180 dias (Uso Contínuo)** vs. **30 dias corridos**.
  2. **`human_pharmacy_c1_c5` — Farmácia Humana (Portaria ANVISA/SVS nº 344/1998):**
     - **2 vias obrigatórias por padrão** (*1ª Via — Retenção da Farmácia / Drogaria*, *2ª Via — Orientação ao Responsável Legal*).
     - Inclui **Identificação do Responsável Legal / Adquirente** e os quadros obrigatórios de **Identificação do Comprador** e **Identificação do Fornecedor** em cada via.
- **Validação (`app/src/lib/validators/documents.ts`):** `createRxControlledSchema` aceita itens estruturados (`items`, com `quantityInWords` opcional) e/ou texto livre (`freeTextBody` até `12.000` chars), `generalNotes` (até `8.000` chars), `attachedGuidanceBlocks` (até 10 blocos) e **rejeita** emissão quando tanto `items` quanto `freeTextBody` estiverem vazios ou apenas com espaços em branco.
- **Identificação unificada (`isControlledRxDocument`):** retorna `true` imediatamente para `docType: "rx_controlled"` (independente do título ou payload), mantendo retrocompatibilidade para receitas legadas `rx_simple` contendo *"Controle Especial"*.
- **Escopo explícito frente aos portais governamentais:** produtos **industrializados** sujeitos ao **SIPEAGRO** (MAPA) e receitas digitais com **QR Code SNCR** (ANVISA) continuam exigindo emissão nos respectivos portais oficiais/plataformas homologadas; o sistema permite arquivar o PDF oficial emitido na aba **Anexos** do paciente para preservar o histórico clínico completo.

### 11.3 Integrações Clínicas e Interface
- **Linha do tempo (`GET /api/pets/[id]/timeline`):** inclui registros `rx_controlled` com marcação `isControlledRx`.
- **Resumo clínico por IA (`POST /api/pets/[id]/clinical-summary`):** considera prescrições `rx_controlled` na extração anonimizada de medicações em uso (mantendo `redactPotentialPii` e aviso de revisão humana obrigatória).
- **Pré-preenchimento de documentos (`GET /api/pets/[id]/term-draft` e `GET /api/pets/[id]/referral-draft`):** aproveita a receita controlada mais recente ao compor minutas de termos e cartas de encaminhamento.
- **Interface (`app/src/components/clinical/DocumentsTab.tsx`):** filtro dedicado, destaque visual *"Controle Especial"*, formulário próprio com alternância de categoria (MAPA 837/2025 vs. ANVISA 344/98), opção de uso contínuo (180 dias), quantidade de vias (2 ou 3), dados do **Responsável Legal**, itens estruturados/texto livre e blocos de orientação em 1 clique.

### 11.4 Estratégia de Testes de Regressão e Domínio
- **`app/src/lib/__tests__/pdf-generator.test.ts`:**
  - Helper `renderWithoutWrapWarnings` espiona `console.warn` e `console.error` e falha caso qualquer mensagem corresponda a `/can't wrap between pages/i`.
  - Casos de regressão cobertos: `referral_report` gigante (`>= 10.500` chars, `>= 3` páginas), `lab_order` extenso (`35` exames customizados + múltiplos blocos de preparo, `>= 2` páginas), `rx_simple` longa (`dosageInstructions >= 1.500` chars + `generalNotes >= 3.000` chars, `>= 2` páginas), `rx_controlled` (`mapa_compounded`, 3 vias, uso contínuo + blocos de orientação, `>= 3` páginas) e `rx_controlled` (`human_pharmacy_c1_c5`, 2 vias, `freeTextBody`, `>= 2` páginas).
- **`app/src/lib/__tests__/documents-domain.test.ts`:**
  - Cobre `formatControlledRxNumber` (normalização, fallback e rejeição de ano/sequência inválidos), `isControlledRxDocument` para `rx_controlled`, `RX_CONTROLLED_CATEGORY_META` (`defaultCopies` 3 e 2) e validações Zod de `createDocumentSchema` para `rx_controlled` (estruturado, texto livre, uso contínuo + blocos e rejeição de documento vazio).

### 11.4 Termo de Consentimento Informado — Uso de Trilostano (`tcle_trilostane`)
- Adicionado ao catálogo `CONSENT_TERM_KINDS` / `CFMV_TERMS_CATALOG` em `app/src/lib/cfmv-terms.ts` (agora **13 modelos**: 11 termos + 2 atestados, sem necessidade de migration no banco).
- Preserva integralmente o conteúdo clínico do modelo oficial da profissional (indicação para Hipercortisolismo/HAC/Síndrome de Cushing, 6 possíveis efeitos adversos incluindo insuficiência adrenal aguda e desequilíbrios eletrolíticos, 6 declarações do Responsável Legal, sinais de emergência presencial e cortesia de WhatsApp com resposta em até 24h), adaptado para a terminologia CRMV **"Responsável Legal"**.
- `GET /api/pets/[id]/term-draft` pré-preenche automaticamente a descrição quando há receita recente contendo `trilostan`, e `ConsentTermModal.tsx` pré-preenche `guardianRg` a partir de `pet.tutor.rg`.
- `render-documents.tsx` exibe os títulos específicos do modelo (`Informações sobre o Medicamento`, `Possíveis Efeitos Adversos`, `Declarações do Responsável Legal`) em layout compacto (1 página exata por via).

### 11.5 Empacotamento Standalone (Docker / Next.js) das Fontes Padrão do PDFKit
- O `pdfkit` utilizado pelo `@react-pdf/renderer` carrega dinamicamente em tempo de execução os arquivos `./standard-fonts/<Fonte>.cjs` e `./standard-fonts/chunks/*`. Em builds `output: "standalone"`, o rastreamento automático (`@vercel/nft`) omitia esse diretório, causando falha `MODULE_NOT_FOUND` (`./standard-fonts/Helvetica.cjs`) ao gerar PDFs ao vivo em produção.
- Para garantir o funcionamento contínuo no container de produção (`endocrino-app`), `app/next.config.ts` inclui `"pdfkit"` em `serverExternalPackages` e declara `outputFileTracingIncludes` para `./node_modules/pdfkit/js/standard-fonts/**/*` e `./node_modules/pdfkit/js/data/**/*` nas rotas `/api/**/*`, reforçado em `app/Dockerfile` (estágio `runner`) pela cópia explícita desses dois diretórios para `/app/node_modules/pdfkit/js/`.

---

## 12. Vínculo Rápido e em Lote de Clínicas Parceiras (21/12/2026)

### 12.1 Contexto e Modelo de Dados
- Como o **VetSmart Prontuário** não exportava vínculo de clínica parceira/de origem por paciente, os 76 pacientes e 41 atendimentos migrados iniciaram sem `referring_clinic_id` / `clinic_id`.
- **Nenhuma migration adicional foi necessária:** reutiliza integralmente `pets.referring_clinic_id`, `pets.referring_vet_name`, `pets.referring_vet_phone` e `appointments.clinic_id` já existentes em `app/src/db/schema.ts`.

### 12.2 Contratos de API e Segurança
- **`GET /api/pets?clinicId=unassigned|<uuid>`:**
  - Filtro `clinicId` validado via `petListQuerySchema` (`"unassigned"` aplica `isNull(pets.referringClinicId)`; UUID aplica `eq(pets.referringClinicId, clinicId)`).
  - Retorna `tutorCity` em cada item de `PetListItemDTO` (para facilitar o reconhecimento da região na triagem) e `unassignedCount` (contagem de pacientes sem clínica dentro do filtro `status` atual).
- **`POST /api/pets/bulk-clinic`:**
  - Protegida por `requireSession()` no próprio handler (`401` sem sessão) e validada com `bulkAssignClinicSchema` (1 a 200 UUIDs deduplicados, `referringClinicId` UUID ou `null` para desvincular, `syncPastUnassignedAppointments` default `false`).
  - Executa em `db.transaction`: atualiza `pets.referring_clinic_id` e, somente quando `syncPastUnassignedAppointments = true` e `referringClinicId !== null`, preenche `appointments.clinic_id` apenas em atendimentos `location_type = 'clinic'` com `clinic_id IS NULL`.
  - **Regra financeira inegociável:** o vínculo retroativo de histórico **nunca** cria, altera ou remove registros em `financial_entries` (sem cobrança retroativa de `room_fee`).
  - Grava auditoria em `audit_logs` (`action: "pets.bulk_assign_clinic"`).
- **`PATCH /api/pets/[id]`:**
  - Aceita `syncPastUnassignedAppointments` apenas quando acompanhado de ao menos um campo real do paciente (`updatePetSchema`), permitindo sincronizar atendimentos passados sem clínica ao editar a ficha individual e retornando `updatedAppointmentsCount`.

### 12.3 Interface e Fluxo Operacional
- **`/pacientes` (`app/src/app/(dashboard)/pacientes/page.tsx`):** filtro por clínica (incluindo *"Sem clínica (N)"*), aviso com atalho direto para `/clinicas` quando não houver clínicas cadastradas, e modo **"Vincular Clínicas"** com barra fixa de seleção em lote + dropdown de salvamento instantâneo por card.
- **`/pacientes/[id]` (`app/src/app/(dashboard)/pacientes/[id]/page.tsx` + `EditPetReferralQuickModal`):** botão rápido **"Vincular clínica"** / **"Alterar"** no card de encaminhamento do cabeçalho do prontuário.
- **`/agenda` (`app/src/app/(dashboard)/agenda/page.tsx`):** ao abrir novo agendamento (ou selecionar o paciente / deep link `?novo=1&petId=...`), pré-seleciona automaticamente a clínica padrão do paciente e sua cidade, exibindo indicação discreta e preservando a escolha manual caso o usuário altere o local.
- **Edição direta de agendamentos em `/agenda`:** botão **"Editar"** nos cards com status `scheduled`, `confirmed` ou `no_show` conectado à rota `PATCH /api/appointments/[id]`, permitindo alternar `Domicílio ↔ Clínica Parceira`, trocar clínica, cidade, endereço/sala, data, horário, duração, tipo de atendimento, paciente e observações antes da conclusão (sem alterar lançamentos financeiros).

### 12.4 Testes
- **`app/tests/bulk-clinic.test.ts`:** valida guard `401` de `POST /api/pets/bulk-clinic` sem sessão e regras Zod de `bulkAssignClinicSchema`, `petListQuerySchema` (`clinicId`) e `updatePetSchema` (`syncPastUnassignedAppointments`).

---

## 13. Envio Automático e em 1 Clique via WhatsApp — Evolution API v2.4.0-rc2 (30/12/2026)

### 13.1 Escopo e Arquitetura Isolada
Integração direta com a **Evolution API v2.4.0-rc2** já em operação na VPS (`83.136.219.44`), utilizando uma **instância dedicada exclusivamente ao número da Médica Veterinária Andreza Moreira** (isolada das instâncias do `biopet`). O fluxo manual via `wa.me` é preservado integralmente como *fallback* automático caso a instância não esteja configurada ou esteja desconectada.

- **Mão única (v1):** o sistema envia lembretes e documentos e persiste `provider_message_id` e `provider_remote_jid` em `whatsapp_messages` para futura habilitação opcional de webhook/bot de auto-confirmação. As respostas dos **Responsáveis Legais** chegam diretamente no WhatsApp do celular da profissional.
- **Credenciais seguras:** configuradas somente via variáveis de ambiente (`EVOLUTION_API_BASE_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_INSTANCE_NAME` e `WHATSAPP_CRON_SECRET`), nunca expostas ao navegador, nunca gravadas em banco e nunca commitadas no Git.

### 13.2 Regras de Negócio e Travas de Segurança Clínica
1. **Modos configuráveis por régua (`wa_automation_json` em `settings`):**
   - Cada régua opera em **`auto`** (envio automático direto), **`review_queue`** (gera rascunhos prontos na Central do Dia para revisão/edição/pulo/disparo) ou **`off`** (desativada).
   - **Padrão de fábrica:**
     - **Lembrete de Consulta (D-1 às 09h BRT):** `auto`. Ignora agendamentos cancelados/concluídos, pacientes com `deceased_at`, **Responsáveis Legais** com `wa_opt_out = true` e telefones inválidos/placeholders. Evita duplicidade caso uma confirmação imediata (`appointment_scheduled`) tenha sido enviada nas últimas 12 horas.
     - **Lembrete de Retorno (`next_return_date`, 7 dias antes às 10h BRT):** `review_queue`. Reutiliza `getDueReturns()` e aplica **trava estrita de histórico** (`isReturnDateEligibleForAutomation`): somente datas entre `hoje` e `hoje + returnReminderDaysAhead` são elegíveis (nunca dispara em massa para atrasados legados).
     - **Confirmação imediata ao agendar:** checkbox opcional em `/agenda` (`sendWhatsAppConfirmation`), pré-marcado conforme `defaultSendOnSchedule` quando conectado.
2. **Proteção contra bloqueio de número e duplicidade:**
   - Janela comercial configurável (padrão **08h às 20h**, horário de Brasília) e **domingos bloqueados por padrão** (`sendOnSundays = false`).
   - Espaçamento aleatório entre disparos em lote (`4–7 s`, máx. `15` mensagens por ciclo de cron).
   - **Idempotência rígida:** índice único `whatsapp_messages_dedupe_key_uidx` (`appt_d1:<id>:<YYYY-MM-DD>` e `ret_due:<id>:<YYYY-MM-DD>`). Itens descartados/pulados mantêm `dedupe_key` para não serem recriados.
3. **Envio em 1 Clique com PDF Anexo (Evolution API v2.4.0-rc2):**
   - Utiliza `POST /message/sendMedia/{instance}` com `mediatype: "document"`, `mimetype: "application/pdf"`, `fileName` ASCII sanitizado e `media` em **Base64 puro** (sem prefixo `data:application/pdf;base64,`).
   - **Documentos clínicos (`DocumentsTab.tsx`):** envia automaticamente a versão assinada ICP-Brasil (`signed_pdf_url`) quando existir, ou o PDF original (`pdf_url`). Em `referral_report`, permite escolher envio ao **Responsável Legal** ou à **Clínica Parceira / Colega**.
   - **Recibo de Pagamento (`/financeiro`):** envio do PDF `REC-...` anexado direto ao **Responsável Legal**.
   - **Fechamento Mensal (`/financeiro`):** geração e envio do Extrato PDF `EXT-...` anexado ao WhatsApp da **Clínica Parceira**, atualizando automaticamente o fechamento de `open` para `sent`.

### 13.3 Modelo de Dados e Migration `0007_hard_the_initiative.sql`
- **Novos enums:**
  - `whatsapp_message_kind`: `'appointment_scheduled'`, `'appointment_reminder'`, `'return_reminder'`, `'document_share'`, `'payment_receipt'`, `'clinic_settlement'`, `'manual_test'`.
  - `whatsapp_message_status`: `'pending_review'`, `'queued'`, `'sent'`, `'failed'`, `'cancelled'`, `'skipped'`.
  - `whatsapp_recipient_role`: `'guardian'`, `'clinic'`, `'vet_test'`.
- **Colunas adicionadas:**
  - `tutors.wa_opt_out` (`boolean`, default `false`, `NOT NULL`) — pausa lembretes automáticos por **Responsável Legal** (sem bloquear envios manuais em 1 clique).
  - `settings.wa_automation_json` (`jsonb`, nullable) — guarda preferências de réguas, horários e janela segura.
- **Nova tabela `whatsapp_messages` (23 colunas, 6 FKs `ON DELETE SET NULL`):**
  - Rastreia `kind`, `status`, `dedupe_key` (`UNIQUE`), `recipient_role`, `recipient_name`, `recipient_phone`, `body_text`, `media_filename`, `media_storage_key`, FKs (`pet_id`, `tutor_id`, `clinic_id`, `appointment_id`, `document_id`, `settlement_id`), `provider_message_id`, `provider_remote_jid`, `error_message`, `scheduled_for`, `sent_at`, `created_at`, `updated_at`.
  - Índices: `whatsapp_messages_dedupe_key_uidx`, `whatsapp_messages_status_created_idx`, `whatsapp_messages_appointment_id_idx`, `whatsapp_messages_tutor_id_idx`.

### 13.4 Rotas de API, Segurança, LGPD e Cron VPS
| Método e Rota | Finalidade | Controles de Segurança |
| :--- | :--- | :--- |
| `GET /api/whatsapp/status` | Consulta estado da instância (`open`/`connecting`/`close`) | `requireSession()`, nunca retorna `apiKey`/`baseUrl` |
| `POST /api/whatsapp/connect` | Solicita QR Code / `pairingCode` para pareamento em `/config` | `requireSession()`, `audit_logs` (`whatsapp.connect_qr_requested`) |
| `POST /api/whatsapp/test` | Envia mensagem de teste para o número informado (ou `settings.phone`) | `requireSession()`, Zod (`testWhatsappSchema`), `audit_logs` |
| `POST /api/whatsapp/send` | Disparo em 1 clique (confirmação, retorno, PDF clínico, recibo ou extrato) | `requireSession()`, Zod discriminated union, `readPrivateDocumentPdf` anti *path traversal*, `audit_logs` |
| `GET /api/whatsapp/messages` | Lista fila de revisão (`pending_review`) e histórico recente | `requireSession()`, Zod (`listWhatsappMessagesQuerySchema`) |
| `POST /api/whatsapp/messages/[id]/approve` | Aprova (com texto editado opcional) e dispara | `requireSession()`, Zod, `audit_logs` |
| `POST /api/whatsapp/messages/[id]/cancel` | Pula/cancela item preservando `dedupe_key` | `requireSession()`, `audit_logs` (`whatsapp.message_cancelled`) |
| `POST /api/whatsapp/messages/[id]/retry` | Reenvia mensagem em status `failed` | `requireSession()`, `audit_logs` |
| `POST /api/whatsapp/run-queue` | Executa ciclo de geração + despacho sob demanda | `requireSession()`, `audit_logs` (`whatsapp.automation_cycle_ran`) |
| `POST /api/whatsapp/cron` | Endpoint do agendador local na VPS (`deploy/scripts/whatsapp-cron.sh`) | `Authorization: Bearer <WHATSAPP_CRON_SECRET>` validado com SHA-256 + `crypto.timingSafeEqual` (`503` sem segredo, `401` inválido) |

- **Crontab recomendado na VPS:** `*/15 8-20 * * * /opt/endocrino-andreza/deploy/scripts/whatsapp-cron.sh >> /var/log/endocrino-whatsapp-cron.log 2>&1` (chamando `http://127.0.0.1:3010/api/whatsapp/cron`).
- **Sanitização de erros e LGPD:** mensagens de erro externas têm `apiKey` e `baseUrl` mascarados antes de gravar ou responder; logs de auditoria do ciclo cron são agregados (sem PII); PDFs permanecem exclusivamente em `STORAGE_ROOT` fora de `public/`.

### 13.5 Estratégia de Testes (`app/tests/whatsapp-evolution.test.ts`)
- Guards `401` sem sessão nas 9 rotas de usuário + proteção `503`/`401` do `POST /api/whatsapp/cron`.
- Regras puras em `automation-domain.ts` (normalização de telefones BR e rejeição de placeholders, janela segura/domingos, trava de histórico de retornos e chaves de deduplicação).
- Cliente Evolution API v2.4 com `fetch` mockado (`connectionState`, QR Code, `sendText`, `sendMedia` garantindo **Base64 puro sem prefixo `data:`** e mascaramento de segredos em erros).
- Validators Zod (`waAutomationConfigSchema`, `sendWhatsappSchema`, `waOptOut` em `tutors.ts`).
