import type {
  DocumentType,
  LabOrderPrepBlock,
  ReferralSpecialty,
  RxControlledCategory,
  RxItemOrigin,
  WaTemplatesDTO,
} from "@/lib/api-types";

export const RX_ITEM_ORIGIN_LABELS: Record<RxItemOrigin, string> = {
  veterinary: "Uso Veterinário",
  human_pharmacy: "Farmácia Humana",
  compounded: "Manipulado",
};

export interface ReferralSpecialtyPreset {
  specialty: ReferralSpecialty;
  label: string;
  defaultReason: string;
  defaultAlerts: string;
}

export const REFERRAL_SPECIALTY_PRESETS: readonly ReferralSpecialtyPreset[] = [
  {
    specialty: "cardiology",
    label: "Cardiologia",
    defaultReason:
      "Solicita-se avaliação cardiológica especializada (ecocardiograma / eletrocardiograma) para estadiamento cardiovascular e liberação segura para condutas terapêuticas e eventuais procedimentos anestésicos.",
    defaultAlerts:
      "Atenção à pressão arterial sistólica, hidratação e possíveis interações medicamentosas. Em pacientes em uso de insulina ou trilostano, evitar jejuns prolongados sem ajuste prévio.",
  },
  {
    specialty: "nephrology",
    label: "Nefrologia",
    defaultReason:
      "Solicita-se avaliação nefrológica para investigação e acompanhamento conjunto de função renal, proteinúria e manejo hidroeletrolítico.",
    defaultAlerts:
      "Avaliar risco de nefropatia associada à hipertensão ou doença metabólica crônica. Ajustar doses de fármacos com depuração renal e evitar anti-inflamatórios não esteroidais sempre que possível.",
  },
  {
    specialty: "dermatology",
    label: "Dermatologia",
    defaultReason:
      "Solicita-se avaliação dermatológica para investigação de lesões cutâneas, alopecia, piodermites recorrentes ou otites crônicas associadas ou não ao quadro metabólico de base.",
    defaultAlerts:
      "Evitar uso de corticoides sistêmicos, injetáveis ou tópicos de alta absorção sem comunicação prévia, pois podem descompensar o controle glicêmico e interferir em testes hormonais.",
  },
  {
    specialty: "gastroenterology",
    label: "Gastroenterologia",
    defaultReason:
      "Solicita-se avaliação gastroenterológica para investigação de vômitos, diarreia crônica, alterações hepáticas ou pancreáticas e definição de suporte nutricional adequado.",
    defaultAlerts:
      "Em pacientes em uso de insulina, episódios de hiporexia ou vômito elevam o risco de hipoglicemia. Em uso de trilostano, sinais gastrointestinais exigem suspensão preventiva e investigação de hipoadrenocorticismo.",
  },
  {
    specialty: "hospitalization",
    label: "Internação / Urgência",
    defaultReason:
      "Encaminhamento para suporte hospitalar, monitorização intensiva, estabilização hidroeletrolítica e acompanhamento clínico continuado.",
    defaultAlerts:
      "Monitorar glicemia seriada, pressão arterial, eletrólitos e estado neurológico. Confirmar horário e dose exatos das medicações contínuas com o Responsável Legal antes de novas administrações.",
  },
  {
    specialty: "other",
    label: "Outra Especialidade",
    defaultReason:
      "Encaminhamento para avaliação complementar especializada e acompanhamento clínico integrado.",
    defaultAlerts:
      "Manter as medicações de uso contínuo conforme prescrição vigente e comunicar previamente antes de introduzir corticoides ou modificar horários de alimentação em pacientes diabéticos.",
  },
];

/**
 * Identifica receitas de controle especial (`rx_controlled` ou `rx_simple` contendo "controle especial").
 */
export function isControlledRxDocument(doc: {
  docType: DocumentType;
  title: string;
  payloadJson?: unknown;
}): boolean {
  if (doc.docType === "rx_controlled") {
    return true;
  }

  if (doc.docType !== "rx_simple") {
    return false;
  }

  const pattern = /controle\s+especial/i;
  if (pattern.test(doc.title)) {
    return true;
  }

  if (doc.payloadJson === undefined || doc.payloadJson === null) {
    return false;
  }

  try {
    return pattern.test(JSON.stringify(doc.payloadJson));
  } catch {
    return false;
  }
}

/**
 * Verifica lacunas cadastrais críticas do Responsável Legal (telefone válido e CPF com 11 dígitos).
 */
export function getTutorMissingFields(tutor: {
  phone?: string | null;
  cpf?: string | null;
}): { missingPhone: boolean; missingCpf: boolean; hasMissing: boolean } {
  const rawPhone = tutor.phone?.trim() ?? "";
  const phoneDigits = rawPhone.replace(/\D/g, "");
  const missingPhone =
    rawPhone.length === 0 ||
    /n[aã]o informado|sem telefone|pendente/i.test(rawPhone) ||
    phoneDigits.length < 8;

  const rawCpf = tutor.cpf?.trim() ?? "";
  const cpfDigits = rawCpf.replace(/\D/g, "");
  const missingCpf = rawCpf.length === 0 || cpfDigits.length < 11;

  return {
    missingPhone,
    missingCpf,
    hasMissing: missingPhone || missingCpf,
  };
}

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  rx_simple: "Receita Simples",
  rx_compounded: "Receita Manipulada",
  rx_controlled: "Receita de Controle Especial",
  lab_order: "Pedido de Exames",
  referral_report: "Laudo de Contra-referência",
  payment_receipt: "Recibo de Pagamento",
  clinic_settlement_pdf: "Extrato Mensal de Clínica",
  consent_term: "Termo / Atestado CFMV",
};

export const DOCUMENT_CODE_PREFIX: Record<DocumentType, string> = {
  rx_simple: "RX",
  rx_compounded: "RX",
  rx_controlled: "CE",
  lab_order: "EX",
  referral_report: "CR",
  payment_receipt: "REC",
  clinic_settlement_pdf: "EXT",
  consent_term: "TRM",
};

export const RX_CONTROLLED_CATEGORY_META: Record<
  RxControlledCategory,
  {
    label: string;
    shortLabel: string;
    normLabel: string;
    defaultCopies: 2 | 3;
    legalNote: string;
  }
> = {
  mapa_compounded: {
    label: "Manipulado Veterinário Controlado (Portaria MAPA 837/2025)",
    shortLabel: "Manipulado Controlado (MAPA)",
    normLabel: "Portaria MAPA nº 837/2025",
    defaultCopies: 3,
    legalNote:
      "Emissão em receituário próprio com numeração Cadastro MAPA + assinatura ICP-Brasil (3 vias: Farmácia, Responsável Legal e Prontuário).",
  },
  human_pharmacy_c1_c5: {
    label: "Controle Especial — Farmácia Humana (Portaria ANVISA 344/98)",
    shortLabel: "Farmácia Humana (Port. 344/98)",
    normLabel: "Portaria ANVISA/SVS nº 344/1998",
    defaultCopies: 2,
    legalNote:
      "Receituário de Controle Especial em 2 vias com quadros de Identificação do Comprador e do Fornecedor.",
  },
};

/**
 * Formata a numeração sequencial obrigatória de receita de controle especial
 * (ex.: MV00480272022-0001-2026).
 */
export function formatControlledRxNumber(
  mapaRegistration: string | null | undefined,
  year: number,
  sequence: number,
): string {
  if (!Number.isInteger(year) || year < 2000 || year > 9999) {
    throw new Error(
      `Ano inválido para numeração de receita controlada: ${String(year)}`,
    );
  }
  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new Error(
      `Sequência inválida para numeração de receita controlada: ${String(sequence)}`,
    );
  }

  const sanitized = (mapaRegistration ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  const baseCode = sanitized.length > 0 ? sanitized : "CRMV17386";
  const seqPadded = String(sequence).padStart(4, "0");
  return `${baseCode}-${seqPadded}-${year}`;
}

/**
 * Gera código único formatado para documentos emitidos (ex.: RX-2026-0001, REC-2026-0042).
 */
export function formatDocumentCode(
  docType: DocumentType,
  year: number,
  sequence: number,
): string {
  if (!Number.isInteger(year) || year < 2000 || year > 9999) {
    throw new Error(`Ano inválido para código de documento: ${String(year)}`);
  }
  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new Error(
      `Sequência inválida para código de documento: ${String(sequence)}`,
    );
  }

  const prefix = DOCUMENT_CODE_PREFIX[docType];
  const seqPadded = String(sequence).padStart(4, "0");
  return `${prefix}-${year}-${seqPadded}`;
}

export interface CalculateCompoundedQuantityInput {
  dosesPerDay: number;
  durationDays: number;
  extraMarginUnits?: number;
}

export interface CalculateCompoundedQuantityResult {
  baseUnits: number;
  extraMarginUnits: number;
  totalUnits: number;
}

/**
 * Calcula unidades totais de manipulação a partir de doses/dia, duração e margem de segurança.
 */
export function calculateCompoundedQuantity(
  input: CalculateCompoundedQuantityInput,
): CalculateCompoundedQuantityResult {
  const { dosesPerDay, durationDays, extraMarginUnits = 0 } = input;

  if (!Number.isFinite(dosesPerDay) || dosesPerDay <= 0) {
    throw new Error("Doses por dia deve ser um número maior que zero.");
  }
  if (!Number.isFinite(durationDays) || durationDays <= 0) {
    throw new Error("Duração do tratamento deve ser maior que zero.");
  }
  if (!Number.isInteger(extraMarginUnits) || extraMarginUnits < 0) {
    throw new Error("Margem extra deve ser um inteiro maior ou igual a zero.");
  }

  const baseUnits = Math.ceil(dosesPerDay * durationDays);
  const totalUnits = baseUnits + extraMarginUnits;

  return {
    baseUnits,
    extraMarginUnits,
    totalUnits,
  };
}

export type LabOrderCategory =
  | "hormonal"
  | "glycemic"
  | "biochem"
  | "image_cardio"
  | "urinalysis";

export type LabOrderPrepKey =
  | "lddst"
  | "acth_trilostane"
  | "glycemic_curve"
  | "fasting_8_12h"
  | "blood_pressure"
  | "urinalysis";

export interface LabOrderCatalogItem {
  code: string;
  name: string;
  category: LabOrderCategory;
  prepKey: LabOrderPrepKey | null;
}

export const LAB_ORDER_CATEGORY_LABELS: Record<LabOrderCategory, string> = {
  hormonal: "Testes Hormonais (Adrenal & Tireoide)",
  glycemic: "Controle Glicêmico",
  biochem: "Bioquímica & Hemograma",
  urinalysis: "Urinálise & Função Renal Urinária",
  image_cardio: "Imagem & Pressão Arterial",
};

export const LAB_ORDER_CATALOG: readonly LabOrderCatalogItem[] = [
  {
    code: "LDDST",
    name: "Teste de Supressão com Baixa Dose de Dexametasona — Cortisol Basal, 4h e 8h",
    category: "hormonal",
    prepKey: "lddst",
  },
  {
    code: "ACTH_STIM",
    name: "Teste de Estímulo com ACTH",
    category: "hormonal",
    prepKey: "acth_trilostane",
  },
  {
    code: "CORTISOL_POST_TRILOSTANE",
    name: "Cortisol Pós-Trilostano",
    category: "hormonal",
    prepKey: "acth_trilostane",
  },
  {
    code: "GLYCEMIC_CURVE",
    name: "Curva Glicêmica Seriada",
    category: "glycemic",
    prepKey: "glycemic_curve",
  },
  {
    code: "FRUCTOSAMINE_LAB",
    name: "Frutosamina Sérica",
    category: "glycemic",
    prepKey: "fasting_8_12h",
  },
  {
    code: "GLUCOSE_LAB",
    name: "Glicemia Sérica",
    category: "glycemic",
    prepKey: "fasting_8_12h",
  },
  {
    code: "T4_TOTAL_TSH",
    name: "T4 Total + T4 Livre por Diálise + TSH Canino",
    category: "hormonal",
    prepKey: "fasting_8_12h",
  },
  {
    code: "LIPID_PROFILE",
    name: "Perfil Lipídico — Colesterol Total e Triglicerídeos",
    category: "biochem",
    prepKey: "fasting_8_12h",
  },
  {
    code: "BIOCHEM_PANEL",
    name: "Perfil Hepático & Renal — ALT, FA, Creatinina, Ureia, SDMA, Eletrólitos",
    category: "biochem",
    prepKey: "fasting_8_12h",
  },
  {
    code: "HEMOG_CBC",
    name: "Hemograma Completo",
    category: "biochem",
    prepKey: null,
  },
  {
    code: "URINALYSIS_UPC",
    name: "Urinálise Completa + Relação Proteína/Creatinina Urinária — RPCU",
    category: "urinalysis",
    prepKey: "urinalysis",
  },
  {
    code: "SYSTOLIC_BP_MEAS",
    name: "Aferição de Pressão Arterial Sistólica — Doppler",
    category: "image_cardio",
    prepKey: "blood_pressure",
  },
  {
    code: "US_ABDOMEN",
    name: "Ultrassonografia Abdominal + Adrenais",
    category: "image_cardio",
    prepKey: "fasting_8_12h",
  },
];

const PREP_KEY_ORDER: readonly LabOrderPrepKey[] = [
  "lddst",
  "acth_trilostane",
  "glycemic_curve",
  "fasting_8_12h",
  "urinalysis",
  "blood_pressure",
];

const CATALOG_BY_CODE = new Map<string, LabOrderCatalogItem>(
  LAB_ORDER_CATALOG.map((item) => [item.code, item]),
);

/**
 * Gera blocos deduplicados de preparo e coleta em ordem lógica a partir dos códigos de exames.
 */
export function buildAutomaticPrepInstructions(
  examCodes: string[],
  customPostTrilostaneWindow?: string,
): LabOrderPrepBlock[] {
  const neededKeys = new Set<LabOrderPrepKey>();

  for (const rawCode of examCodes) {
    const item = CATALOG_BY_CODE.get(rawCode.trim().toUpperCase());
    if (item?.prepKey) {
      neededKeys.add(item.prepKey);
    }
  }

  const windowText =
    customPostTrilostaneWindow?.trim() ||
    "4 a 6 horas após a administração da dose da manhã com alimento";

  const blocks: LabOrderPrepBlock[] = [];

  for (const key of PREP_KEY_ORDER) {
    if (!neededKeys.has(key)) continue;

    switch (key) {
      case "lddst":
        blocks.push({
          prepKey: "lddst",
          title: "Teste de Supressão com Baixa Dose de Dexametasona (LDDST)",
          instructions:
            "Realizar coleta basal (T0), administrar dexametasona por via intravenosa conforme protocolo e realizar novas coletas exatamente após 4h e 8h. Manter jejum alimentar conforme orientação clínica e ambiente tranquilo durante o teste.",
        });
        break;
      case "acth_trilostane":
        blocks.push({
          prepKey: "acth_trilostane",
          title: "Cortisol Pós-Trilostano / Teste de Estímulo com ACTH",
          instructions: `Administrar a cápsula de trilostano no horário habitual acompanhada de alimento e realizar a coleta exatamente na janela de ${windowText}. Registrar no pedido o horário exato da administração da medicação e da coleta sanguínea.`,
        });
        break;
      case "glycemic_curve":
        blocks.push({
          prepKey: "glycemic_curve",
          title: "Curva Glicêmica Seriada",
          instructions:
            "Manter a rotina normal de alimentação e aplicação de insulina no horário habitual antes de encaminhar o paciente (não alterar a dose de insulina nem deixar em jejum antes da curva). Informar horário da refeição e da última aplicação.",
        });
        break;
      case "fasting_8_12h":
        blocks.push({
          prepKey: "fasting_8_12h",
          title: "Jejum Alimentar de 8 a 12 Horas",
          instructions:
            "Manter jejum alimentar de 8 a 12 horas antes da coleta, oferecendo água fresca à vontade. Em pacientes diabéticos em uso de insulina, confirmar previamente com a médica veterinária a orientação específica do horário da refeição e da aplicação.",
        });
        break;
      case "urinalysis":
        blocks.push({
          prepKey: "urinalysis",
          title: "Urinálise e Relação Proteína/Creatinina Urinária (RPCU)",
          instructions:
            "Enviar amostra recente de urina (preferencialmente a primeira urina da manhã em frasco estéril, mantida sob refrigeração até a entrega) ou realizar coleta por cistocentese diretamente no laboratório/clínica.",
        });
        break;
      case "blood_pressure":
        blocks.push({
          prepKey: "blood_pressure",
          title: "Aferição de Pressão Arterial Sistólica (Doppler)",
          instructions:
            "Manter o paciente em ambiente calmo e silencioso junto ao Responsável Legal por 10 a 15 minutos antes da aferição para reduzir o efeito jaleco branco.",
        });
        break;
    }
  }

  return blocks;
}

const ONES = [
  "",
  "um",
  "dois",
  "três",
  "quatro",
  "cinco",
  "seis",
  "sete",
  "oito",
  "nove",
  "dez",
  "onze",
  "doze",
  "treze",
  "quatorze",
  "quinze",
  "dezesseis",
  "dezessete",
  "dezoito",
  "dezenove",
];

const TENS = [
  "",
  "",
  "vinte",
  "trinta",
  "quarenta",
  "cinquenta",
  "sessenta",
  "setenta",
  "oitenta",
  "noventa",
];

const HUNDREDS = [
  "",
  "cento",
  "duzentos",
  "trezentos",
  "quatrocentos",
  "quinhentos",
  "seiscentos",
  "setecentos",
  "oitocentos",
  "novecentos",
];

function threeDigitsToWords(n: number): string {
  if (n <= 0 || n > 999) return "";
  if (n === 100) return "cem";

  const h = Math.floor(n / 100);
  const rem = n % 100;
  const parts: string[] = [];

  if (h > 0) {
    parts.push(HUNDREDS[h]);
  }

  if (rem > 0) {
    if (rem < 20) {
      parts.push(ONES[rem]);
    } else {
      const t = Math.floor(rem / 10);
      const u = rem % 10;
      parts.push(u > 0 ? `${TENS[t]} e ${ONES[u]}` : TENS[t]);
    }
  }

  return parts.join(" e ");
}

function integerReaisToWords(reais: number): string {
  if (reais === 0) return "zero reais";
  if (reais === 1) return "um real";

  const millions = Math.floor(reais / 1_000_000);
  const thousands = Math.floor((reais % 1_000_000) / 1_000);
  const units = reais % 1_000;

  let text = "";

  if (millions > 0) {
    text =
      millions === 1
        ? "um milhão"
        : `${threeDigitsToWords(millions)} milhões`;
  }

  if (thousands > 0) {
    const thousandsText =
      thousands === 1 ? "mil" : `${threeDigitsToWords(thousands)} mil`;

    if (!text) {
      text = thousandsText;
    } else if (units === 0 && (thousands < 100 || thousands % 100 === 0)) {
      text = `${text} e ${thousandsText}`;
    } else {
      text = `${text}, ${thousandsText}`;
    }
  }

  if (units > 0) {
    const unitsText = threeDigitsToWords(units);
    if (!text) {
      text = unitsText;
    } else if (units < 100 || units % 100 === 0) {
      text = `${text} e ${unitsText}`;
    } else {
      text = `${text} ${unitsText}`;
    }
  }

  if (reais % 1_000_000 === 0) {
    return `${text} de reais`;
  }

  return `${text} reais`;
}

/**
 * Converte centavos inteiros para valor monetário por extenso em pt-BR (até centenas de milhões).
 */
export function centsToBrlInWords(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new Error(
      `Valor em centavos deve ser um inteiro não negativo: ${String(cents)}`,
    );
  }
  if (cents >= 100_000_000_000) {
    throw new Error(
      `Valor excede o limite suportado para escrita por extenso: ${String(cents)}`,
    );
  }

  if (cents === 0) {
    return "zero reais";
  }

  const reais = Math.floor(cents / 100);
  const centavos = cents % 100;

  const centavosWords =
    centavos === 0
      ? ""
      : centavos === 1
        ? "um centavo"
        : `${threeDigitsToWords(centavos)} centavos`;

  if (reais === 0) {
    return centavosWords;
  }

  const reaisWords = integerReaisToWords(reais);
  return centavosWords ? `${reaisWords} e ${centavosWords}` : reaisWords;
}

export const DEFAULT_WA_TEMPLATES: WaTemplatesDTO = {
  confirm: [
    "Olá, {tutor_nome}! Tudo bem?",
    "Passando para confirmar o atendimento endocrinológico do(a) {pet_nome}:",
    "📅 Data: {data} às {hora}",
    "📍 Local: {local}",
    "",
    "Caso precise de qualquer ajuste ou orientação de preparo/jejum, é só me responder por aqui.",
    "Atenciosamente, Médica Veterinária Andreza Moreira · CRMV-RJ 17386.",
  ].join("\n"),
  return_reminder: [
    "Olá, {tutor_nome}! Tudo bem?",
    "Estou passando para lembrar que o retorno endocrinológico de {pet_nome} está previsto para {data}.",
    "Me responda por aqui com sua preferência de dia, horário ou clínica para agendarmos o acompanhamento.",
    "Atenciosamente, Médica Veterinária Andreza Moreira · CRMV-RJ 17386.",
  ].join("\n"),
  clinic_settlement: [
    "Olá, equipe {clinica}! Tudo bem?",
    "Segue o resumo de repasse de taxa de sala referente ao período {competencia}:",
    "🐾 Atendimentos realizados: {qtd_atendimentos}",
    "💰 Valor total do repasse: {valor_total}",
    "",
    "Qualquer dúvida ou confirmação de dados para pagamento, estou à disposição.",
    "Médica Veterinária Andreza Moreira · CRMV-RJ 17386.",
  ].join("\n"),
  document_share: [
    "Olá, {tutor_nome}! Tudo bem?",
    "Segue o documento ({doc_codigo}) referente ao atendimento de *{pet_nome}*:",
    "{doc_titulo}",
    "{preparo}",
    "Qualquer dúvida sobre as orientações ou posologia, estou à disposição por aqui.",
    "Atenciosamente, Médica Veterinária Andreza Moreira · CRMV-RJ 17386.",
  ].join("\n"),
  payment_receipt: [
    "Olá, {tutor_nome}! Tudo bem?",
    "Segue o recibo de pagamento *{doc_codigo}* referente ao atendimento de *{pet_nome}*:",
    "💰 Valor: {valor_total}",
    "💳 Forma de pagamento: {forma_pagamento}",
    "",
    "Muito obrigada pela confiança!",
    "Atenciosamente, Médica Veterinária Andreza Moreira · CRMV-RJ 17386.",
  ].join("\n"),
};
