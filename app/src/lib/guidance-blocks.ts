import { sql } from "drizzle-orm";
import { db } from "../db";
import { guidanceBlocks } from "../db/schema";

export interface DefaultGuidanceBlockSeed {
  title: string;
  categoryTag: string;
  bodyText: string;
  isDefault: true;
}

const GUIDANCE_BLOCKS_SEED_LOCK_ID = 73860401;

export const DEFAULT_GUIDANCE_BLOCKS: readonly DefaultGuidanceBlockSeed[] = [
  {
    title: "Protocolo de Insulinoterapia (Aplicação e Armazenamento)",
    categoryTag: "Insulinoterapia",
    bodyText: [
      "• Armazenamento: mantenha o frasco ou a caneta de insulina refrigerado entre 2 °C e 8 °C (nunca congele e evite a porta da geladeira, onde há maior variação térmica). Proteja da luz direta e do calor.",
      "• Homogeneização: em insulinas de aspecto turvo/suspenso (como NPH), homogeneíze suavemente rolando o frasco entre as palmas das mãos antes de aspirar — nunca agite vigorosamente, pois isso forma espuma e danifica a molécula. Insulinas transparentes (como glargina) não devem apresentar grumos ou turvação.",
      "• Seringas e agulhas: utilize exclusivamente a seringa ou agulha indicada na prescrição (respeitando a graduação correta em UI para evitar erros graves de dose). Descarte em recipiente rígido apropriado após o uso; não reutilize agulhas.",
      "• Rotina alimentar: siga rigorosamente os horários definidos e ofereça a refeição antes da aplicação. Se o paciente recusar o alimento, vomitar ou parecer prostrado, não aplique a dose e entre em contato para orientação.",
      "• Segurança de dose e validade: jamais ajuste a dose por conta própria sem avaliação veterinária. Anote a data de abertura do frasco ou caneta e descarte conforme o prazo de estabilidade do fabricante ou da prescrição (em geral, 28 a 42 dias após aberto).",
    ].join("\n"),
    isDefault: true,
  },
  {
    title: "Sinais de Alerta — Hipoglicemia e Hiperglicemia",
    categoryTag: "Insulinoterapia",
    bodyText: [
      "• Sinais de hipoglicemia (glicemia muito baixa — EMERGÊNCIA): fraqueza súbita, tremores, cambaleio/descoordenação motora (ataxia), desorientação, salivação excessiva, apatia intensa, convulsões ou perda de consciência.",
      "• Conduta imediata na hipoglicemia: se o paciente estiver consciente e engolindo, esfregue 1 a 2 mL de mel, xarope de glicose ou açúcar dissolvido em pouca água diretamente na gengiva/mucosa oral e encaminhe imediatamente para atendimento veterinário de urgência. Se houver convulsão ou inconsciência, não force líquidos pela boca: aplique pequena quantidade apenas na gengiva com cuidado e leve imediatamente ao pronto-atendimento 24h.",
      "• Sinais de hiperglicemia persistente ou cetoacidose: aumento acentuado da sede e da urina (PU/PD), perda de peso, falta de apetite, vômitos, diarreia, fraqueza/letargia profunda, respiração ofegante ou hálito com odor adocicado (cetona/acetona).",
      "• Atenção: na suspeita de cetoacidose ou piora clínica aguda, não aguarde retorno ambulatorial — procure hospital veterinário 24h imediatamente e informe a última dose e o horário da insulina aplicada.",
    ].join("\n"),
    isDefault: true,
  },
  {
    title: "Monitoramento e Sinais de Alerta — Trilostano (HAC)",
    categoryTag: "Hiperadrenocorticismo",
    bodyText: [
      "• Administração com alimento: ofereça sempre a cápsula de trilostano junto ou imediatamente após uma refeição completa, pois a presença de alimento é essencial para a absorção adequada do medicamento.",
      "• Horário da coleta de controle: no dia do exame de cortisol pós-trilostano, mantenha a rotina normal, administre a medicação com alimento e anote o horário exato para que a coleta sanguínea ocorra dentro da janela solicitada.",
      "• Sinais de alerta (suspender e avisar imediatamente): interrompa a medicação e entre em contato imediatamente se notar vômitos, diarreia, apatia/letargia, fraqueza, tremores ou redução/ausência de apetite (hiporexia ou anorexia).",
      "• Situações agudas: caso esses sinais surjam fora do horário comercial ou evoluam rapidamente, encaminhe o paciente para avaliação imediata em serviço veterinário 24h e informe o uso contínuo de trilostano.",
    ].join("\n"),
    isDefault: true,
  },
  {
    title: "Administração de Levotiroxina Sódica",
    categoryTag: "Tireoide",
    bodyText: [
      "• Regularidade diária: administre a levotiroxina nos mesmos horários todos os dias, mantendo sempre o mesmo padrão em relação às refeições (conforme orientado na receita) para garantir absorção estável.",
      "• Continuidade do fabricante: procure manter a mesma marca comercial ou a mesma farmácia de manipulação de confiança. Caso seja necessário trocar de apresentação ou fabricante, informe antes do retorno para reavaliação.",
      "• Armazenamento: conserve o frasco bem fechado, protegido da luz, do calor e da umidade (evite guardar em banheiros ou próximo ao fogão).",
      "• Retorno laboratorial: para reavaliar o T4 total com segurança, confirme o horário da dose da manhã no dia da coleta e respeite a janela solicitada na prescrição ou no pedido de exames.",
    ].join("\n"),
    isDefault: true,
  },
  {
    title: "Política de Acompanhamento via WhatsApp (48h)",
    categoryTag: "Política de Retorno",
    bodyText: [
      "• Canal para dúvidas pontuais: o WhatsApp é destinado ao envio de dúvidas objetivas relacionadas à receita atual, aos exames solicitados e à adaptação inicial do tratamento.",
      "• Prazo de resposta: as mensagens são respondidas em ordem de chegada em até 48 horas úteis, pois os atendimentos presenciais impedem retorno imediato ao longo do dia.",
      "• Urgências e emergências: quadros agudos (vômitos persistentes, falta de ar, desmaios, convulsões, suspeita de hipoglicemia ou prostração intensa) não devem aguardar resposta por mensagem — procure imediatamente um hospital ou pronto-atendimento veterinário 24h.",
      "• Ajustes de dose e conduta: alterações terapêuticas, renovação de receitas e interpretações clínicas completas dependem de reavaliação em consulta e/ou exames laboratoriais atualizados.",
    ].join("\n"),
    isDefault: true,
  },
  {
    title: "Responsabilidades do Responsável Legal no Tratamento",
    categoryTag: "Geral",
    bodyText: [
      "• Adesão à prescrição: siga fielmente as doses, vias e horários prescritos. Em caso de dificuldade para administrar algum medicamento, comunique a equipe antes de interromper ou adaptar o uso.",
      "• Diário de acompanhamento: sempre que possível, registre peso, apetite, ingestão de água, frequência urinária, eventuais vômitos/diarreia e medições glicêmicas para enriquecer a próxima reavaliação.",
      "• Retornos e exames periódicos: compareça às reavaliações agendadas e realize os exames de controle nos prazos recomendados — eles são indispensáveis para manter o tratamento seguro e eficaz.",
      "• Não automedicar: nunca ofereça medicamentos por conta própria, especialmente corticoides (orais, injetáveis, tópicos ou otológicos), sem avaliação veterinária prévia, pois podem descompensar o quadro clínico e interferir nos resultados hormonais.",
    ].join("\n"),
    isDefault: true,
  },
];

/**
 * Popula os blocos de orientação clínica padrão de forma idempotente e segura sob concorrência.
 * Retorna true quando inseriu os blocos iniciais e false quando a tabela já possuía registros.
 */
export async function ensureDefaultGuidanceBlocks(
  executor: typeof db = db,
): Promise<boolean> {
  const existing = await executor
    .select({ id: guidanceBlocks.id })
    .from(guidanceBlocks)
    .limit(1);

  if (existing.length > 0) {
    return false;
  }

  return executor.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(${GUIDANCE_BLOCKS_SEED_LOCK_ID})`,
    );

    const check = await tx
      .select({ id: guidanceBlocks.id })
      .from(guidanceBlocks)
      .limit(1);

    if (check.length > 0) {
      return false;
    }

    await tx.insert(guidanceBlocks).values([...DEFAULT_GUIDANCE_BLOCKS]);
    return true;
  });
}
