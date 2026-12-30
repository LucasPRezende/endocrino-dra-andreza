import { NextResponse, type NextRequest } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  appointments,
  clinicSettlements,
  financialEntries,
  partnerClinics,
  pets,
  tutors,
} from "@/db/schema";
import { formatCentsToBrl } from "@/lib/money";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { uuidParamSchema } from "@/lib/validators/common";
import { validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

function escapeHtml(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatYmdBr(ymd: string): string {
  const parts = ymd.slice(0, 10).split("-");
  if (parts.length !== 3) return ymd;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatPeriodYmBr(periodYm: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(periodYm);
  if (!match) return periodYm;
  return `${match[2]}/${match[1]}`;
}

const VISIT_LABELS: Record<string, string> = {
  first_consult: "Primeira consulta",
  return_free: "Retorno gratuito",
  return_paid: "Retorno pago",
  glycemic_curve: "Curva glicêmica",
  test_procedure: "Teste / procedimento",
};

const SETTLEMENT_STATUS_LABELS: Record<string, string> = {
  open: "Em aberto",
  sent: "Enviado à clínica",
  paid: "Pago / Quitado",
};

export async function GET(
  req: NextRequest,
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

  const settlementId = parsedId.data;

  const [row] = await db
    .select({
      settlement: clinicSettlements,
      clinic: partnerClinics,
    })
    .from(clinicSettlements)
    .innerJoin(
      partnerClinics,
      eq(clinicSettlements.clinicId, partnerClinics.id),
    )
    .where(eq(clinicSettlements.id, settlementId))
    .limit(1);

  if (!row) {
    return NextResponse.json(
      { error: "Demonstrativo de repasse não encontrado." },
      { status: 404 },
    );
  }

  const entryRows = await db
    .select({
      entry: financialEntries,
      visitType: appointments.visitType,
      petName: pets.name,
      tutorName: tutors.name,
    })
    .from(financialEntries)
    .leftJoin(appointments, eq(financialEntries.appointmentId, appointments.id))
    .leftJoin(pets, eq(appointments.petId, pets.id))
    .leftJoin(tutors, eq(pets.tutorId, tutors.id))
    .where(eq(financialEntries.settlementId, settlementId))
    .orderBy(
      asc(financialEntries.competenceDate),
      asc(financialEntries.createdAt),
    );

  const { settlement, clinic } = row;
  const periodLabel = formatPeriodYmBr(settlement.periodYm);
  const statusLabel =
    SETTLEMENT_STATUS_LABELS[settlement.status] ?? settlement.status;
  const generatedDateBr = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date());

  const rowsHtml =
    entryRows.length === 0
      ? `<tr><td colspan="5" class="empty">Nenhum lançamento vinculado a este fechamento.</td></tr>`
      : entryRows
          .map((item, idx) => {
            const patientText = item.petName
              ? `${item.petName}${item.tutorName ? ` (${item.tutorName})` : ""}`
              : item.entry.description;
            const visitText = item.visitType
              ? (VISIT_LABELS[item.visitType] ?? item.visitType)
              : "Taxa de sala";
            const statusText =
              item.entry.status === "paid"
                ? "Pago"
                : item.entry.status === "waived"
                  ? "Isenta"
                  : "Pendente";

            return `
              <tr>
                <td>${idx + 1}</td>
                <td>${escapeHtml(formatYmdBr(item.entry.competenceDate))}</td>
                <td>${escapeHtml(patientText)}</td>
                <td>${escapeHtml(visitText)} <span class="badge-muted">(${escapeHtml(statusText)})</span></td>
                <td class="num">${escapeHtml(formatCentsToBrl(item.entry.amountCents))}</td>
              </tr>
            `;
          })
          .join("");

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Demonstrativo de Repasse — ${escapeHtml(clinic.name)} (${escapeHtml(periodLabel)})</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 14mm 15mm;
    }
    * {
      box-sizing: border-box;
    }
    body {
      margin: 0;
      padding: 24px 16px 48px;
      font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
      color: #1E293B;
      background: #F4F1F7;
      line-height: 1.45;
    }
    .toolbar {
      max-width: 820px;
      margin: 0 auto 16px;
      padding: 12px 18px;
      background: #FFFFFF;
      border: 1px solid rgba(81, 36, 98, 0.16);
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      font-size: 13px;
      color: #475569;
    }
    .toolbar strong {
      color: #512462;
    }
    .sheet {
      max-width: 820px;
      margin: 0 auto;
      background: #FFFFFF;
      border-radius: 16px;
      overflow: hidden;
      box-shadow: 0 10px 30px rgba(30, 41, 59, 0.08);
    }
    .header {
      background: #512462;
      color: #FFFFFF;
      padding: 28px 32px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 20px;
    }
    .brand-title {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }
    .brand-sub {
      margin: 4px 0 0;
      font-size: 13px;
      color: #F3ECF6;
    }
    .doc-badge {
      background: rgba(255, 255, 255, 0.14);
      border: 1px solid rgba(255, 255, 255, 0.25);
      border-radius: 10px;
      padding: 8px 14px;
      text-align: right;
      font-size: 12px;
    }
    .doc-badge strong {
      display: block;
      font-size: 14px;
      margin-top: 2px;
    }
    .content {
      padding: 28px 32px 32px;
    }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
      margin-bottom: 24px;
    }
    .card {
      background: #F3ECF6;
      border: 1px solid rgba(81, 36, 98, 0.12);
      border-radius: 12px;
      padding: 14px 16px;
    }
    .card-label {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #512462;
      font-weight: 700;
      margin-bottom: 4px;
    }
    .card-value {
      font-size: 16px;
      font-weight: 700;
      color: #1E293B;
    }
    .card-sub {
      font-size: 12px;
      color: #475569;
      margin-top: 3px;
    }
    .status-pill {
      display: inline-block;
      margin-top: 4px;
      padding: 2px 10px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      background: ${settlement.status === "paid" ? "#D1FAE5" : "#FEF3C7"};
      color: ${settlement.status === "paid" ? "#065F46" : "#92400E"};
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 8px;
      font-size: 13px;
    }
    th {
      text-align: left;
      padding: 10px 12px;
      background: #F8FAFC;
      border-bottom: 2px solid #E2E8F0;
      color: #512462;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    th.num, td.num {
      text-align: right;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    td {
      padding: 10px 12px;
      border-bottom: 1px solid #E2E8F0;
      vertical-align: top;
    }
    td.empty {
      text-align: center;
      color: #64748B;
      padding: 24px;
    }
    .badge-muted {
      color: #64748B;
      font-size: 12px;
    }
    tfoot td {
      border-top: 2px solid #512462;
      border-bottom: none;
      padding-top: 14px;
      font-weight: 700;
      font-size: 15px;
      color: #512462;
    }
    .footer {
      margin-top: 28px;
      padding-top: 16px;
      border-top: 1px solid #E2E8F0;
      font-size: 12px;
      color: #64748B;
      display: flex;
      justify-content: space-between;
      gap: 16px;
    }
    @media print {
      body {
        background: #FFFFFF;
        padding: 0;
      }
      .no-print {
        display: none !important;
      }
      .sheet {
        box-shadow: none;
        border-radius: 0;
        max-width: none;
      }
    }
  </style>
</head>
<body>
  <div class="toolbar no-print">
    <div>
      <strong>Imprimir / Salvar PDF:</strong> use o atalho do navegador (<strong>Ctrl+P</strong> no Windows ou <strong>Cmd+P</strong> no Mac) e selecione <em>Salvar como PDF</em>.
    </div>
    <div>Período ${escapeHtml(periodLabel)}</div>
  </div>

  <main class="sheet">
    <header class="header">
      <div>
        <h1 class="brand-title">Endocrinologia Veterinária</h1>
        <p class="brand-sub">Médica Veterinária Andreza Moreira · CRMV-RJ Nº 17386</p>
        <p class="brand-sub">Atendimento Especializado Volante — Volta Redonda e Sul Fluminense</p>
      </div>
      <div class="doc-badge">
        Demonstrativo de Repasse
        <strong>${escapeHtml(periodLabel)}</strong>
      </div>
    </header>

    <section class="content">
      <div class="summary-grid">
        <div class="card">
          <div class="card-label">Clínica Parceira</div>
          <div class="card-value">${escapeHtml(clinic.name)}</div>
          <div class="card-sub">${escapeHtml(clinic.city)}${clinic.financeContact ? ` · ${escapeHtml(clinic.financeContact)}` : ""}</div>
        </div>
        <div class="card">
          <div class="card-label">Atendimentos no Período</div>
          <div class="card-value">${settlement.totalConsultsCount} ${settlement.totalConsultsCount === 1 ? "atendimento" : "atendimentos"}</div>
          <div class="status-pill">${escapeHtml(statusLabel)}</div>
        </div>
        <div class="card">
          <div class="card-label">Total de Taxa de Sala</div>
          <div class="card-value">${escapeHtml(formatCentsToBrl(settlement.totalAmountCents))}</div>
          <div class="card-sub">${settlement.paidAt ? `Pago em ${escapeHtml(formatYmdBr(settlement.paidAt.toISOString()))}` : `Emitido em ${escapeHtml(generatedDateBr)}`}</div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Data</th>
            <th>Paciente / Descrição</th>
            <th>Tipo</th>
            <th class="num">Valor</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="4">Total consolidado do repasse (${escapeHtml(periodLabel)})</td>
            <td class="num">${escapeHtml(formatCentsToBrl(settlement.totalAmountCents))}</td>
          </tr>
        </tfoot>
      </table>

      <footer class="footer">
        <span>Documento gerado para conferência de repasse mensal entre clínica parceira e atendimento volante.</span>
        <span>M. V. Andreza Moreira · CRMV-RJ 17386</span>
      </footer>
    </section>
  </main>
</body>
</html>`;

  await recordAuditLog({
    userId: session.user.id,
    action: "clinic_settlement.statement_viewed",
    entityType: "clinic_settlement",
    entityId: settlementId,
    metadata: {
      clinicId: clinic.id,
      periodYm: settlement.periodYm,
    },
    req,
  });

  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}
