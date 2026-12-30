/**
 * Catálogo oficial de Termos de Consentimento Livre e Esclarecido (TCLE),
 * Termo de Esclarecimento e Atestados Veterinários previstos na
 * Resolução CFMV nº 1.321/2020 (disponibilizados pelo CRMV-RJ em
 * https://www.crmvrj.org.br/downloads/).
 *
 * Convenção CRMV aplicada: utilizar sempre "Responsável Legal".
 */

export const CONSENT_TERM_KINDS = [
  "tcle_trilostane",
  "tcle_exams",
  "tcle_risk_therapy",
  "tcle_anesthesia",
  "tcle_surgery",
  "tcle_hospitalization",
  "tcle_euthanasia",
  "tcle_discharge_against_advice",
  "tcle_body_release",
  "tcle_necropsy",
  "tcle_body_donation",
  "health_certificate",
  "death_certificate",
] as const;

export type ConsentTermKind = (typeof CONSENT_TERM_KINDS)[number];
export type CfmvTermCategory = "term" | "certificate";

export interface CfmvTermTemplate {
  kind: ConsentTermKind;
  category: CfmvTermCategory;
  shortLabel: string;
  officialTitle: string;
  anexoRef: string;
  requiresGuardianSignature: boolean;
  defaultIncludeWitness: boolean;
  procedureLabel: string;
  procedurePlaceholder: string;
  defaultProcedureText: string;
  defaultRisksAndGuidance: string;
  defaultDeclarationText: string;
}

export const CFMV_TERMS_CATALOG: Readonly<
  Record<ConsentTermKind, CfmvTermTemplate>
> = {
  tcle_trilostane: {
    kind: "tcle_trilostane",
    category: "term",
    shortLabel: "TCLE Uso de Trilostano",
    officialTitle: "Termo de Consentimento Informado — Uso de Trilostano",
    anexoRef: "Termo Específico — Tratamento com Trilostano",
    requiresGuardianSignature: true,
    defaultIncludeWitness: false,
    procedureLabel: "Informações sobre o Medicamento (Trilostano)",
    procedurePlaceholder:
      "Informações sobre o medicamento e esquema terapêutico proposto com Trilostano...",
    defaultProcedureText:
      "O Trilostano é um medicamento utilizado no tratamento do Hipercortisolismo (também conhecido por Hiperadrenocorticismo / Síndrome de Cushing) em cães e, em alguns casos, em outras espécies. Seu uso visa reduzir a produção excessiva de corticosteroides pelas glândulas adrenais, proporcionando melhora clínica do quadro do animal. O tratamento requer monitoramento rigoroso e ajustes de dose conforme necessário.",
    defaultRisksAndGuidance:
      "Fui informado(a) de que o uso do Trilostano pode causar efeitos colaterais, incluindo, mas não se limitando a:\n• Letargia\n• Perda de apetite\n• Insuficiência adrenal aguda\n• Vômitos e diarreia\n• Hipoglicemia\n• Desequilíbrios eletrolíticos",
    defaultDeclarationText:
      "Declaro, na qualidade de Responsável Legal pelo animal acima identificado, que fui devidamente informado(a) pela Médica Veterinária Andreza Moreira de Souza, CRMV-RJ Nº 17386, sobre o diagnóstico do meu animal e a necessidade do uso do medicamento Trilostano.\n\nDeclaro que recebi informações claras e suficientes sobre a indicação do Trilostano, seu modo de administração, benefícios esperados, possíveis efeitos adversos, riscos do tratamento e a necessidade de acompanhamento clínico e laboratorial periódico, para garantir a segurança e a eficácia do uso do medicamento.\n\nDeclaro que tive a oportunidade de esclarecer todas as minhas dúvidas, compreendi as orientações fornecidas e autorizo o uso do medicamento em meu animal, sob a indicação e supervisão da Médica Veterinária responsável.\n\nComprometo-me a seguir rigorosamente as recomendações médicas, administrar o medicamento conforme prescrito, comparecer aos retornos, realizar os exames solicitados e comunicar imediatamente à Médica Veterinária qualquer alteração no estado de saúde do meu animal ou qualquer suspeita de reação adversa.\n\nFui orientado(a) quanto aos sinais de alerta e às situações que caracterizam urgência ou emergência, estando ciente de que, nesses casos, devo procurar atendimento veterinário imediato em serviço de urgência/emergência, não devendo aguardar resposta por WhatsApp.\n\nEstou ciente de que o atendimento via WhatsApp é disponibilizado como uma cortesia para esclarecimento de dúvidas relacionadas ao tratamento, não substitui consulta ou atendimento de urgência e que as mensagens poderão ser respondidas em até 24 horas, conforme a disponibilidade da equipe.\n\nDeclaro, por fim, que compreendi todas as informações prestadas, estou ciente das responsabilidades envolvidas no tratamento e concordo livre e espontaneamente com sua realização, firmando o presente termo.",
  },
  tcle_exams: {
    kind: "tcle_exams",
    category: "term",
    shortLabel: "TCLE para Exames",
    officialTitle:
      "Termo de Consentimento Livre e Esclarecido para Realização de Exames",
    anexoRef: "Resolução CFMV nº 1.321/2020 — Anexo III",
    requiresGuardianSignature: true,
    defaultIncludeWitness: false,
    procedureLabel: "Exames / Coletas Solicitados",
    procedurePlaceholder:
      "Ex.: Coleta seriada de cortisol pós-ACTH / Teste de supressão com baixa dose de dexametasona / Curva glicêmica...",
    defaultProcedureText:
      "Realização de exames laboratoriais e/ou testes dinâmicos complementares para avaliação clínica veterinária.",
    defaultRisksAndGuidance:
      "Foram esclarecidos o objetivo diagnóstico, a necessidade de contenção física ou química (quando aplicável), o preparo prévio (jejum ou janela medicamentosa) e eventuais riscos inerentes ao procedimento, tais como hematomas no local da punção, estresse transitório, reações adversas a fármacos utilizados em testes dinâmicos e limitações laboratoriais.",
    defaultDeclarationText:
      "Declaro, na qualidade de Responsável Legal pelo animal acima identificado, que fui devidamente esclarecido(a) pela Médica Veterinária responsável quanto à indicação, metodologia, preparo e eventuais riscos envolvidos na realização do(s) exame(s) descrito(s) neste termo. Autorizo expressamente sua execução e me comprometo a seguir as orientações prévias e posteriores recebidas.",
  },
  tcle_risk_therapy: {
    kind: "tcle_risk_therapy",
    category: "term",
    shortLabel: "TCLE Procedimento Terapêutico de Risco",
    officialTitle:
      "Termo de Consentimento Livre e Esclarecido para Realização de Procedimento Terapêutico de Risco",
    anexoRef: "Resolução CFMV nº 1.321/2020 — Anexo IV",
    requiresGuardianSignature: true,
    defaultIncludeWitness: false,
    procedureLabel: "Procedimento / Terapia Proposta",
    procedurePlaceholder:
      "Ex.: Ajuste de terapia farmacológica de margem estreita / Protocolo de estabilização intensiva...",
    defaultProcedureText:
      "Execução do protocolo terapêutico prescrito pela Médica Veterinária responsável, com monitorização clínica periódica conforme evolução do paciente.",
    defaultRisksAndGuidance:
      "Foram apresentados os benefícios esperados, alternativas terapêuticas disponíveis, necessidade de monitorização periódica e possíveis efeitos adversos, intercorrências ou ausência de resposta ao tratamento proposto, incluindo riscos graves inerentes à condição clínica do paciente.",
    defaultDeclarationText:
      "Declaro, na qualidade de Responsável Legal pelo animal acima identificado, ter recebido todas as informações claras e suficientes sobre o procedimento terapêutico proposto, seus benefícios, alternativas e riscos. Ciente de que a medicina veterinária não é uma ciência exata e não assegura garantia de resultado, autorizo a realização do tratamento e comprometo-me a comunicar prontamente qualquer alteração clínica observada.",
  },
  tcle_anesthesia: {
    kind: "tcle_anesthesia",
    category: "term",
    shortLabel: "TCLE Procedimentos Anestésicos",
    officialTitle:
      "Termo de Consentimento Livre e Esclarecido para Realização de Procedimentos Anestésicos",
    anexoRef: "Resolução CFMV nº 1.321/2020 — Anexo VII",
    requiresGuardianSignature: true,
    defaultIncludeWitness: false,
    procedureLabel: "Procedimento Anestésico / Sedação Prevista",
    procedurePlaceholder:
      "Ex.: Sedação leve / Anestesia geral inalatória para procedimento diagnóstico ou cirúrgico...",
    defaultProcedureText:
      "Sedação / anestesia veterinária sob monitorização multiparamétrica para viabilizar o procedimento indicado.",
    defaultRisksAndGuidance:
      "Qualquer procedimento de sedação, tranquilização ou anestesia envolve riscos inerentes à resposta individual do organismo, comorbidades prévias, idade e estado clínico do paciente, podendo ocorrer hipotensão, alterações respiratórias ou cardíacas, reações alérgicas e, em casos raros, óbito. Exames pré-anestésicos reduzem, mas não eliminam totalmente tais riscos.",
    defaultDeclarationText:
      "Declaro, na qualidade de Responsável Legal pelo animal acima identificado, que recebi informações completas sobre a modalidade anestésica indicada, seus benefícios e riscos associados. Autorizo a equipe médica veterinária a executar a anestesia e a adotar as medidas de suporte ou emergência necessárias durante e após o procedimento.",
  },
  tcle_surgery: {
    kind: "tcle_surgery",
    category: "term",
    shortLabel: "TCLE Procedimento Cirúrgico",
    officialTitle:
      "Termo de Consentimento Livre e Esclarecido para Realização de Procedimento Cirúrgico",
    anexoRef: "Resolução CFMV nº 1.321/2020 — Anexo VI",
    requiresGuardianSignature: true,
    defaultIncludeWitness: false,
    procedureLabel: "Procedimento Cirúrgico Previsto",
    procedurePlaceholder: "Ex.: Biópsia / Cirurgia eletiva ou terapêutica...",
    defaultProcedureText:
      "Realização do procedimento cirúrgico veterinário indicado em avaliação clínica prévia, conforme planejamento técnico informado ao Responsável Legal.",
    defaultRisksAndGuidance:
      "Foram esclarecidos o objetivo cirúrgico, os cuidados pré e pós-operatórios e os riscos inerentes à cirurgia, incluindo sangramento, infecção, deiscência de pontos, reações inflamatórias, complicações anestésicas, necessidade de reintervenção e, eventualmente, risco de óbito.",
    defaultDeclarationText:
      "Declaro, na qualidade de Responsável Legal pelo animal acima identificado, ter sido informado(a) de forma clara sobre a indicação, benefícios, alternativas e riscos do procedimento cirúrgico descrito. Autorizo sua realização, bem como condutas médicas complementares indispensáveis para preservar a vida e o bem-estar do paciente durante o ato operatório.",
  },
  tcle_hospitalization: {
    kind: "tcle_hospitalization",
    category: "term",
    shortLabel: "TCLE Internação e Tratamento",
    officialTitle:
      "Termo de Consentimento Livre e Esclarecido para Internação e Tratamento Clínico ou Pós-Cirúrgico",
    anexoRef: "Resolução CFMV nº 1.321/2020 — Anexo VIII",
    requiresGuardianSignature: true,
    defaultIncludeWitness: false,
    procedureLabel: "Indicação de Internação / Plano de Tratamento",
    procedurePlaceholder:
      "Ex.: Estabilização clínica de cetoacidose / Monitorização glicêmica e fluidoterapia intensiva...",
    defaultProcedureText:
      "Internação veterinária para estabilização clínica, fluidoterapia, medicações e monitorização contínua dos parâmetros vitais.",
    defaultRisksAndGuidance:
      "A internação tem por objetivo o monitoramento contínuo e o suporte terapêutico do paciente. O Responsável Legal declara ciência da evolução imprevisível de quadros clínicos críticos, dos custos e normas de visita/boletins do estabelecimento, bem como da possibilidade de realização de exames e medicações de urgência.",
    defaultDeclarationText:
      "Declaro, na qualidade de Responsável Legal pelo animal acima identificado, que autorizo a internação e o tratamento clínico ou pós-cirúrgico indicado, bem como os exames e cuidados necessários ao restabelecimento do paciente. Comprometo-me a manter meus dados de contato atualizados e a acatar as normas sanitárias e de visitação informadas.",
  },
  tcle_euthanasia: {
    kind: "tcle_euthanasia",
    category: "term",
    shortLabel: "TCLE para Eutanásia",
    officialTitle:
      "Termo de Consentimento Livre e Esclarecido para Realização de Eutanásia",
    anexoRef: "Resolução CFMV nº 1.321/2020 — Anexo IX",
    requiresGuardianSignature: true,
    defaultIncludeWitness: true,
    procedureLabel: "Justificativa Clínica para Indicação de Eutanásia",
    procedurePlaceholder:
      "Ex.: Quadro irreversível refratário ao tratamento, com comprometimento severo do bem-estar animal...",
    defaultProcedureText:
      "Quadro clínico grave e irreversível, sem resposta satisfatória às terapias disponíveis e com comprometimento severo do bem-estar animal.",
    defaultRisksAndGuidance:
      "A eutanásia será realizada por médica veterinária devidamente habilitada, seguindo rigorosamente os princípios éticos e protocolos de bem-estar animal estabelecidos pelo CFMV (Resolução CFMV nº 1.000/2012), visando à indução rápida e indolor de inconsciência seguida de parada cardiorrespiratória.",
    defaultDeclarationText:
      "Declaro, na qualidade de Responsável Legal pelo animal acima identificado, que fui plenamente esclarecido(a) sobre o diagnóstico, o prognóstico irreversível e a inexistência de alternativas terapêuticas eficazes para evitar o sofrimento do paciente. Livre de qualquer coação, autorizo expressamente a realização do procedimento de eutanásia.",
  },
  tcle_discharge_against_advice: {
    kind: "tcle_discharge_against_advice",
    category: "term",
    shortLabel: "Termo de Retirada Sem Alta Médica",
    officialTitle:
      "Termo de Esclarecimento para Retirada de Animal do Serviço Veterinário Sem Alta Médica",
    anexoRef: "Resolução CFMV nº 1.321/2020 — Anexo X",
    requiresGuardianSignature: true,
    defaultIncludeWitness: true,
    procedureLabel: "Condição Clínica no Momento da Retirada",
    procedurePlaceholder:
      "Ex.: Paciente em estabilização clínica com necessidade de monitoramento contínuo...",
    defaultProcedureText:
      "Paciente em acompanhamento clínico veterinário, com recomendação técnica expressa de manutenção dos cuidados antes da alta médica.",
    defaultRisksAndGuidance:
      "A retirada do animal antes da alta médica veterinária pode resultar em agravamento rápido do quadro clínico, descompensação metabólica, complicações irreversíveis, sequelas permanentes ou óbito, assumindo o Responsável Legal integralmente a responsabilidade por tal decisão.",
    defaultDeclarationText:
      "Declaro, na qualidade de Responsável Legal pelo animal acima identificado, que solicito por minha livre vontade a retirada do paciente sem alta médica veterinária, apesar das orientações e alertas de risco recebidos. Assumo integral responsabilidade pelas consequências decorrentes da interrupção do acompanhamento indicado.",
  },
  tcle_body_release: {
    kind: "tcle_body_release",
    category: "term",
    shortLabel: "TCLE Retirada de Corpo em Óbito",
    officialTitle:
      "Termo de Consentimento Livre e Esclarecido para Retirada de Corpo de Animal em Óbito",
    anexoRef: "Resolução CFMV nº 1.321/2020 — Anexo V",
    requiresGuardianSignature: true,
    defaultIncludeWitness: false,
    procedureLabel: "Dados do Óbito e Destinação Informada",
    procedurePlaceholder:
      "Ex.: Data/hora do óbito e destinação escolhida (cremação / sepultamento conforme legislação sanitária)...",
    defaultProcedureText:
      "Retirada do corpo do animal em óbito para destinação final adequada (cremação ou sepultamento) sob responsabilidade do Responsável Legal, conforme legislação sanitária vigente.",
    defaultRisksAndGuidance:
      "O Responsável Legal foi orientado quanto às normas sanitárias e ambientais vigentes para transporte e destinação adequada do corpo de animal em óbito, a fim de evitar riscos à saúde pública e ao meio ambiente.",
    defaultDeclarationText:
      "Declaro, na qualidade de Responsável Legal pelo animal acima identificado, que recebi o corpo do animal em óbito sob minha inteira responsabilidade, comprometendo-me a providenciar sua destinação adequada em conformidade com a legislação sanitária e ambiental vigente.",
  },
  tcle_necropsy: {
    kind: "tcle_necropsy",
    category: "term",
    shortLabel: "TCLE para Realização de Necropsia",
    officialTitle:
      "Termo de Consentimento Livre e Esclarecido para Realização de Necropsia",
    anexoRef: "Resolução CFMV nº 1.321/2020 — Anexo XI",
    requiresGuardianSignature: true,
    defaultIncludeWitness: false,
    procedureLabel: "Finalidade da Necropsia / Solicitação",
    procedurePlaceholder:
      "Ex.: Investigação diagnóstica post-mortem e coleta de fragmentos para exame histopatológico...",
    defaultProcedureText:
      "Realização de exame necroscópico para investigação diagnóstica post-mortem, incluindo eventual coleta de amostras para análise laboratorial.",
    defaultRisksAndGuidance:
      "O procedimento necroscópico envolve abertura anatômica e eventual coleta de amostras biológicas para análises laboratoriais complementares. Após a conclusão dos exames, o corpo será destinado conforme acordado entre o Responsável Legal e o serviço responsável.",
    defaultDeclarationText:
      "Declaro, na qualidade de Responsável Legal pelo animal acima identificado, que fui esclarecido(a) quanto à finalidade, execução técnica e destinação posterior do corpo na realização de necropsia, autorizando expressamente o procedimento e a coleta de amostras quando necessária.",
  },
  tcle_body_donation: {
    kind: "tcle_body_donation",
    category: "term",
    shortLabel: "TCLE Doação para Ensino e Pesquisa",
    officialTitle:
      "Termo de Consentimento Livre e Esclarecido de Doação de Corpo de Animal para Fins de Ensino e Pesquisa",
    anexoRef: "Resolução CFMV nº 1.321/2020 — Anexo XII",
    requiresGuardianSignature: true,
    defaultIncludeWitness: false,
    procedureLabel: "Instituição Destinatária / Finalidade",
    procedurePlaceholder:
      "Ex.: Doação destinada à instituição de ensino superior credenciada para fins acadêmicos...",
    defaultProcedureText:
      "Doação gratuita e espontânea do corpo do animal para fins exclusivos de ensino, treinamento técnico e pesquisa científica em medicina veterinária.",
    defaultRisksAndGuidance:
      "A doação é gratuita, irrevogável após a entrega e visa exclusivamente a atividades éticas de ensino, treinamento técnico e pesquisa científica em medicina veterinária, observando-se as normas sanitárias aplicáveis e a não devolução posterior do corpo.",
    defaultDeclarationText:
      "Declaro, na qualidade de Responsável Legal pelo animal acima identificado, que cedo de forma livre, gratuita e espontânea o corpo do animal para fins exclusivos de ensino e pesquisa científica, ciente de que não haverá devolução do corpo após o recebimento pela instituição destinatária.",
  },
  health_certificate: {
    kind: "health_certificate",
    category: "certificate",
    shortLabel: "Atestado Sanitário",
    officialTitle: "Atestado Sanitário (Saúde Animal)",
    anexoRef: "Resolução CFMV nº 1.321/2020 — Anexo I",
    requiresGuardianSignature: false,
    defaultIncludeWitness: false,
    procedureLabel: "Finalidade do Atestado / Exame Clínico",
    procedurePlaceholder:
      "Ex.: Viagem nacional / Atestado de aptidão clínica geral (sem sinais de doença infectocontagiosa)...",
    defaultProcedureText:
      "Avaliação clínica veterinária geral para comprovação de higidez aparente e aptidão sanitária na presente data.",
    defaultRisksAndGuidance:
      "Atestado válido exclusivamente para as condições clínicas avaliadas na data do exame, devendo ser acompanhado da carteira de vacinação atualizada quando exigido para transporte ou hospedagem.",
    defaultDeclarationText:
      "Atesto, para os devidos fins, que o animal acima identificado foi submetido a exame clínico veterinário nesta data, encontrando-se clinicamente sadio e isento de sinais aparentes de doenças infectocontagiosas, ectoparasitoses evidentes ou alterações clínicas incompatíveis com a finalidade informada.",
  },
  death_certificate: {
    kind: "death_certificate",
    category: "certificate",
    shortLabel: "Atestado de Óbito",
    officialTitle: "Atestado de Óbito Veterinário",
    anexoRef: "Resolução CFMV nº 1.321/2020 — Anexo II",
    requiresGuardianSignature: false,
    defaultIncludeWitness: false,
    procedureLabel: "Data/Hora e Causa Provável ou Confirmada do Óbito",
    procedurePlaceholder:
      "Ex.: Óbito constatado em ___/___/___ às ___:___. Causa provável / circunstâncias clínicas...",
    defaultProcedureText:
      "Constatação clínica de óbito nesta data, conforme registro em prontuário médico veterinário.",
    defaultRisksAndGuidance:
      "Recomenda-se a destinação adequada do corpo conforme as normas sanitárias e ambientais do município, evitando enterramento irregular ou exposição ambiental.",
    defaultDeclarationText:
      "Atesto, para os devidos fins, que o animal acima identificado veio a óbito conforme as informações e circunstâncias clínicas registradas neste documento, tendo sido constatado o óbito mediante exame físico compatível.",
  },
};

export const CFMV_TERMS_LIST: readonly CfmvTermTemplate[] =
  CONSENT_TERM_KINDS.map((kind) => CFMV_TERMS_CATALOG[kind]);

export function getCfmvTermTemplate(kind: ConsentTermKind): CfmvTermTemplate {
  return CFMV_TERMS_CATALOG[kind];
}

/**
 * Calcula e formata a idade legível a partir de uma data ISO (YYYY-MM-DD),
 * ex.: "8 anos e 3 meses (nasc. 15/03/2018)" ou "9 meses (nasc. 21/03/2026)".
 */
export function formatPetAgeFromBirthDate(
  birthDateIso: string | null | undefined,
  now: Date = new Date(),
): string | null {
  if (!birthDateIso) return null;
  const clean = birthDateIso.trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) return null;

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const birthCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    birthCheck.getUTCFullYear() !== year ||
    birthCheck.getUTCMonth() !== month - 1 ||
    birthCheck.getUTCDate() !== day
  ) {
    return null;
  }

  const nowYear = now.getUTCFullYear();
  const nowMonth = now.getUTCMonth() + 1;
  const nowDay = now.getUTCDate();

  const birthBr = `${match[3]}/${match[2]}/${match[1]}`;
  let years = nowYear - year;
  let months = nowMonth - month;
  if (nowDay < day) {
    months -= 1;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  if (years < 0) {
    return `Nasc.: ${birthBr}`;
  }

  const parts: string[] = [];
  if (years > 0) {
    parts.push(`${years} ${years === 1 ? "ano" : "anos"}`);
  }
  if (months > 0) {
    parts.push(`${months} ${months === 1 ? "mês" : "meses"}`);
  }

  if (parts.length === 0) {
    return `Menos de 1 mês (nasc. ${birthBr})`;
  }

  return `${parts.join(" e ")} (nasc. ${birthBr})`;
}
