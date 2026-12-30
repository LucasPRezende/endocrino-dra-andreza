import { NextResponse, type NextRequest } from "next/server";
import { and, desc, eq, gte, inArray, isNull, ne, or } from "drizzle-orm";
import { db } from "@/db";
import {
  appointments,
  clinicalNotes,
  documents,
  labMarkers,
  labReports,
} from "@/db/schema";
import type {
  ReferralDraftDTO,
  RxCompoundedPayload,
  RxControlledPayload,
  RxSimplePayload,
} from "@/lib/api-types";
import { MARKER_DEFINITION_BY_CODE, isMarkerCode } from "@/lib/clinical-domain";
import { formatIsoDateBr } from "@/lib/pdf/PdfLetterheadLayout";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { uuidParamSchema } from "@/lib/validators/common";
import { validationErrorResponse } from "@/app/api/_lib/http";
import { loadPetDocumentContext } from "@/app/api/documents/_lib";

export const dynamic = "force-dynamic";

const MCS_LABELS: Record<string, string> = {
  normal: "Massa muscular preservada",
  mild_loss: "Perda muscular leve",
  moderate_loss: "Perda muscular moderada",
  severe_loss: "Perda muscular severa",
};

function formatDatePtBr(date: Date): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

function buildActiveMedicationsText(
  rxDocs: Array<typeof documents.$inferSelect>,
): string {
  const lines: string[] = [];

  const latestSimple = rxDocs.find((d) => d.docType === "rx_simple");
  if (
    latestSimple?.payloadJson &&
    typeof latestSimple.payloadJson === "object" &&
    "items" in latestSimple.payloadJson
  ) {
    const payload = latestSimple.payloadJson as RxSimplePayload;
    for (const item of payload.items ?? []) {
      lines.push(
        `• ${item.drugName} (${item.presentation}, ${item.route}): ${item.dosageInstructions}`,
      );
    }
  }

  const latestCompounded = rxDocs.find((d) => d.docType === "rx_compounded");
  if (
    latestCompounded?.payloadJson &&
    typeof latestCompounded.payloadJson === "object" &&
    "formulas" in latestCompounded.payloadJson
  ) {
    const payload = latestCompounded.payloadJson as RxCompoundedPayload;
    for (const formula of payload.formulas ?? []) {
      lines.push(
        `• ${formula.activeIngredient} ${formula.concentration} (${formula.pharmaceuticalForm}): ${formula.posology}`,
      );
    }
  }

  const latestControlled = rxDocs.find((d) => d.docType === "rx_controlled");
  if (
    latestControlled?.payloadJson &&
    typeof latestControlled.payloadJson === "object" &&
    "items" in latestControlled.payloadJson
  ) {
    const payload = latestControlled.payloadJson as RxControlledPayload;
    for (const item of payload.items ?? []) {
      if (item?.drugName?.trim()) {
        lines.push(
          `• ${item.drugName} (${item.presentation}, ${item.route}): ${item.dosageInstructions}`,
        );
      }
    }
  }

  return lines.length > 0
    ? lines.join("\n")
    : "Nenhuma prescrição emitida registrada no prontuário até o momento.";
}

function buildClinicalAlerts(params: {
  allergies: string | null;
  diagnosisTags: string[];
  systolicBp: number | null;
}): string {
  const alerts: string[] = [];

  if (params.allergies?.trim()) {
    alerts.push(`Alergias / restrições relatadas: ${params.allergies.trim()}.`);
  }

  if (params.systolicBp !== null && params.systolicBp >= 160) {
    alerts.push(
      `Pressão arterial sistólica elevada (${params.systolicBp} mmHg) — atenção ao risco de lesão em órgão-alvo e manejo anestésico.`,
    );
  }

  const normalizedTags = params.diagnosisTags.map((t) => t.toLowerCase());

  if (normalizedTags.some((t) => t.includes("diabetes"))) {
    alerts.push(
      "Diabetes Mellitus: ajustar protocolo de jejum pré-anestésico e dose de insulina no dia de procedimentos, monitorando glicemia para evitar hipoglicemia ou cetose.",
    );
  }

  if (normalizedTags.some((t) => t.includes("cushing") || t.includes("hac"))) {
    alerts.push(
      "Hiperadrenocorticismo: maior suscetibilidade a fragilidade cutânea, infecções secundárias, atraso cicatricial e eventos tromboembólicos.",
    );
  }

  if (
    normalizedTags.some(
      (t) => t.includes("addison") || t.includes("hipoadrenocorticismo"),
    )
  ) {
    alerts.push(
      "Hipoadrenocorticismo: paciente sob risco de crise addisoniana em situações de estresse/cirurgia — considerar suplementação de estresse com glicocorticoide e controle hidroeletrolítico.",
    );
  }

  if (normalizedTags.some((t) => t.includes("hipotireoid"))) {
    alerts.push(
      "Hipotireoidismo: atenção à possível redução do metabolismo hepático de fármacos sedativos/anestésicos e recuperação mais lenta.",
    );
  }

  if (normalizedTags.some((t) => t.includes("hipertireoid"))) {
    alerts.push(
      "Hipertireoidismo Felino: avaliar risco cardiovascular/taquiarritmias, hipertensão arterial e função renal mascarada antes de sedação.",
    );
  }

  if (alerts.length === 0) {
    alerts.push(
      "Monitorar parâmetros metabólicos, glicemia e pressão arterial antes de eventuais procedimentos sedativos ou cirúrgicos.",
    );
  }

  return alerts.join("\n");
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const { id } = await context.params;
  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return validationErrorResponse(parsedId.error);
  }
  const petId = parsedId.data;

  const petContext = await loadPetDocumentContext(petId);
  if (!petContext) {
    return NextResponse.json(
      { error: "Paciente não encontrado." },
      { status: 404 },
    );
  }

  const [latestNote] = await db
    .select()
    .from(clinicalNotes)
    .where(eq(clinicalNotes.petId, petId))
    .orderBy(desc(clinicalNotes.updatedAt))
    .limit(1);

  const verifiedMarkerRows = await db
    .select({ marker: labMarkers })
    .from(labMarkers)
    .leftJoin(labReports, eq(labMarkers.labReportId, labReports.id))
    .where(
      and(
        eq(labMarkers.petId, petId),
        or(isNull(labMarkers.labReportId), ne(labReports.status, "draft_ai")),
      ),
    )
    .orderBy(desc(labMarkers.measuredAt), desc(labMarkers.createdAt))
    .limit(60);

  const rxDocs = await db
    .select()
    .from(documents)
    .where(
      and(
        eq(documents.petId, petId),
        inArray(documents.docType, [
          "rx_simple",
          "rx_compounded",
          "rx_controlled",
        ]),
      ),
    )
    .orderBy(desc(documents.createdAt))
    .limit(10);

  const [nextAppointment] = await db
    .select({
      scheduledAt: appointments.scheduledAt,
      nextReturnDate: appointments.nextReturnDate,
    })
    .from(appointments)
    .where(
      and(
        eq(appointments.petId, petId),
        gte(appointments.scheduledAt, new Date()),
      ),
    )
    .orderBy(appointments.scheduledAt)
    .limit(1);

  const findingParts: string[] = [];
  if (latestNote) {
    const vitals: string[] = [];
    if (latestNote.weightKg) {
      vitals.push(`Peso: ${latestNote.weightKg} kg`);
    }
    if (latestNote.bcs1To9) {
      vitals.push(`ECC: ${latestNote.bcs1To9}/9`);
    }
    if (latestNote.mcs) {
      vitals.push(`EMM: ${MCS_LABELS[latestNote.mcs] ?? latestNote.mcs}`);
    }
    if (latestNote.systolicBp) {
      vitals.push(`PAS: ${latestNote.systolicBp} mmHg`);
    }
    if (vitals.length > 0) {
      findingParts.push(`Parâmetros recentes: ${vitals.join(" | ")}.`);
    }
    if (latestNote.physicalExamText?.trim()) {
      findingParts.push(
        `Exame físico: ${latestNote.physicalExamText.trim()}`,
      );
    }
    if (latestNote.assessmentText?.trim()) {
      findingParts.push(`Avaliação clínica: ${latestNote.assessmentText.trim()}`);
    }
  }

  const clinicalFindings =
    findingParts.length > 0
      ? findingParts.join("\n")
      : "Sem evolução SOAP registrada até o momento.";

  const latestByCode = new Map<string, string>();
  for (const row of verifiedMarkerRows) {
    const m = row.marker;
    if (latestByCode.has(m.markerCode)) continue;
    const def = isMarkerCode(m.markerCode)
      ? MARKER_DEFINITION_BY_CODE[m.markerCode]
      : null;
    const label = def?.label ?? m.markerCode;
    const val = Number.parseFloat(m.valueNumeric);
    const valStr = Number.isFinite(val) ? String(val) : m.valueNumeric;
    latestByCode.set(
      m.markerCode,
      `• ${label}: ${valStr} ${m.unit} (${formatDatePtBr(m.measuredAt)})`,
    );
  }

  const labSummary =
    latestByCode.size > 0
      ? Array.from(latestByCode.values()).slice(0, 12).join("\n")
      : "Sem marcadores laboratoriais verificados registrados até o momento.";

  const diagnosisTags = latestNote?.diagnosisTags ?? [];
  const currentDiagnosis =
    diagnosisTags.length > 0
      ? diagnosisTags.join(", ")
      : "Em acompanhamento / investigação endocrinológica.";

  const activeMedications = buildActiveMedicationsText(rxDocs);

  const clinicalAlerts = buildClinicalAlerts({
    allergies: petContext.pet.allergies,
    diagnosisTags,
    systolicBp: latestNote?.systolicBp ?? null,
  });

  const reevaluationForecast = nextAppointment?.scheduledAt
    ? `Próximo atendimento agendado para ${formatDatePtBr(nextAppointment.scheduledAt)}.`
    : nextAppointment?.nextReturnDate
      ? `Retorno endocrinológico previsto para ${formatIsoDateBr(nextAppointment.nextReturnDate)}.`
      : "Reavaliação endocrinológica programada conforme evolução clínica e exames de controle.";

  const draft: ReferralDraftDTO = {
    petId,
    recipientClinicName: petContext.referringClinic?.name ?? "",
    recipientVetName: petContext.pet.referringVetName ?? "",
    referralReason:
      "Contra-referência endocrinológica com resumo clínico, achados laboratoriais e plano terapêutico para alinhamento com a equipe encaminhadora.",
    clinicalFindings,
    labSummary,
    currentDiagnosis,
    activeMedications,
    clinicalAlerts,
    reevaluationForecast,
  };

  return NextResponse.json({ draft }, { status: 200 });
}
