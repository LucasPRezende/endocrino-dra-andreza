import * as fs from "node:fs";
import * as path from "node:path";
import { eq } from "drizzle-orm";
import { hashPassword } from "../lib/security/password";
import {
  partnerClinics,
  prescriptionTemplates,
  settings,
  users,
} from "./schema";

function loadEnvIfNeeded(): void {
  const candidates = [
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "app/.env"),
  ];

  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    const raw = fs.readFileSync(envPath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let value = trimmed.slice(eqIdx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
    break;
  }
}

async function seed(): Promise<void> {
  loadEnvIfNeeded();

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set.");
  }

  const { db, queryClient } = await import("./index");

  try {
    const adminEmail =
      process.env.SEED_ADMIN_EMAIL?.trim() || "andreza.moreiras.vet@gmail.com";
    const adminPassword = process.env.SEED_ADMIN_PASSWORD?.trim();
    if (!adminPassword) {
      throw new Error(
        "SEED_ADMIN_PASSWORD must be set in environment or app/.env before running seed."
      );
    }

    const passwordHash = hashPassword(adminPassword);

    // 1. Upsert / check-before-insert admin user
    const existingUsers = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, adminEmail))
      .limit(1);

    if (existingUsers.length === 0) {
      await db.insert(users).values({
        email: adminEmail,
        name: "Andreza Moreira",
        crmv: "CRMV-RJ Nº 17386",
        role: "admin",
        passwordHash,
        totpEnabled: false,
        isActive: true,
      });
      console.log(`[seed] Created admin user: ${adminEmail}`);
    } else {
      await db
        .update(users)
        .set({
          name: "Andreza Moreira",
          crmv: "CRMV-RJ Nº 17386",
          role: "admin",
          isActive: true,
        })
        .where(eq(users.id, existingUsers[0].id));
      console.log(`[seed] Verified existing admin user: ${adminEmail}`);
    }

    // 2. Check-before-insert global settings
    const existingSettings = await db
      .select({ id: settings.id, mapaRegistration: settings.mapaRegistration })
      .from(settings)
      .limit(1);

    if (existingSettings.length === 0) {
      await db.insert(settings).values({
        vetName: "Andreza Moreira",
        crmv: "CRMV-RJ Nº 17386",
        mapaRegistration: "MV00480272022",
        phone: "(24) 99999-9999",
        email: adminEmail,
        defaultReturnDays: 30,
        waTemplatesJson: {
          confirm:
            "Olá, {tutor_nome}! Passando para confirmar o atendimento endocrinológico do(a) {pet_nome} no dia {data} às {hora}, em {local}. Qualquer imprevisto, me avise por aqui.",
          return_reminder:
            "Olá, {tutor_nome}! O retorno endocrinológico do(a) {pet_nome} está previsto para {data}. Gostaria de agendar a reavaliação?",
          clinic_settlement:
            "Olá! Segue o resumo de fechamento das taxas de sala referente a {competencia} na {clinica}: {total_consultas} atendimento(s), total de {valor_total}.",
          document_share:
            "Olá, {tutor_nome}! Segue o documento ({doc_codigo} — {doc_titulo}) referente ao atendimento do(a) {pet_nome}. Qualquer dúvida sobre a posologia ou preparo, estou à disposição!",
          payment_receipt:
            "Olá, {tutor_nome}! Segue o recibo de pagamento ({doc_codigo}) no valor de {valor_total} referente ao atendimento do(a) {pet_nome}. Obrigada pela confiança!",
        },
      });
      console.log("[seed] Created initial settings record.");
    } else {
      if (!existingSettings[0].mapaRegistration?.trim()) {
        await db
          .update(settings)
          .set({ mapaRegistration: "MV00480272022", updatedAt: new Date() })
          .where(eq(settings.id, existingSettings[0].id));
        console.log("[seed] Backfilled MAPA registration on existing settings.");
      } else {
        console.log("[seed] Settings record already exists.");
      }
    }

    // 3. Seed 2 sample partner clinics only if table is empty
    const existingClinics = await db
      .select({ id: partnerClinics.id })
      .from(partnerClinics)
      .limit(1);

    if (existingClinics.length === 0) {
      await db.insert(partnerClinics).values([
        {
          name: "Clínica Veterinária Sul Fluminense",
          city: "Volta Redonda",
          address: "Av. Amaral Peixoto, 450 - Centro, Volta Redonda - RJ",
          whatsapp: "24999001122",
          financeContact: "Financeiro / Recepção",
          defaultRoomFeeCents: 6000,
          notes: "Clínica parceira exemplo em Volta Redonda.",
          isActive: true,
        },
        {
          name: "Centro Veterinário Barra Mansa",
          city: "Barra Mansa",
          address: "Rua Duque de Caxias, 180 - Centro, Barra Mansa - RJ",
          whatsapp: "24999003344",
          financeContact: "Administração",
          defaultRoomFeeCents: 7000,
          notes: "Clínica parceira exemplo em Barra Mansa.",
          isActive: true,
        },
      ]);
      console.log("[seed] Created 2 sample partner clinics.");
    } else {
      console.log("[seed] Partner clinics already populated.");
    }

    // 4. Seed 7 endocrinology prescription/lab-order presets only if table is empty
    const existingTemplates = await db
      .select({ id: prescriptionTemplates.id })
      .from(prescriptionTemplates)
      .limit(1);

    if (existingTemplates.length === 0) {
      await db.insert(prescriptionTemplates).values([
        {
          title: "Início Insulina NPH / Glargina",
          docType: "rx_simple",
          conditionTag: "Diabetes Mellitus",
          itemsJson: {
            items: [
              {
                route: "Uso Subcutâneo (SC)",
                drugName: "Insulina Glargina 100 UI/mL (caneta ou frasco) ou Insulina NPH",
                presentation: "Frasco / Caneta 100 UI/mL + Seringas de 100 UI (0,3 mL)",
                quantity: "1 unidade",
                dosageInstructions:
                  "Aplicar ___ UI por via subcutânea a cada 12 horas (08h e 20h), sempre após a refeição completa. Armazenar em geladeira (2°C a 8°C) sem congelar.",
                notes: "Em caso de hiporexia ou vômito, entrar em contato antes da aplicação.",
              },
            ],
            generalNotes:
              "Manter rotina regular de alimentação e horários. Agendar curva glicêmica conforme retorno orientado.",
          },
        },
        {
          title: "Protocolo Emergência Hipoglicemia Domiciliar",
          docType: "rx_simple",
          conditionTag: "Diabetes Mellitus",
          itemsJson: {
            items: [
              {
                route: "Uso Tópico Oral / Mucosa",
                drugName: "Solução de Glicose / Mel / Karo (emergência)",
                presentation: "Frasco uso doméstico",
                quantity: "Uso imediato se necessário",
                dosageInstructions:
                  "Se apresentar fraqueza intensa, tremores, desorientação ou glicemia < 70 mg/dL: aplicar 1 a 2 mL de mel ou glicose líquida na gengiva/mucosa oral se o animal estiver consciente, oferecer alimento assim que responder e NÃO aplicar a próxima dose de insulina sem avaliação.",
                notes: "Se houver convulsão ou inconsciência, encaminhar imediatamente ao pronto-atendimento veterinário 24h.",
              },
            ],
            generalNotes:
              "Protocolo orientativo para o Responsável Legal em caso de sinais clínicos de hipoglicemia.",
          },
        },
        {
          title: "Reposição de Levotiroxina Sódica",
          docType: "rx_simple",
          conditionTag: "Hipotireoidismo",
          itemsJson: {
            items: [
              {
                route: "Uso Oral (VO)",
                drugName: "Levotiroxina Sódica Veterinária",
                presentation: "Comprimidos (ajustar miligramagem ao peso)",
                quantity: "1 caixa",
                dosageInstructions:
                  "Administrar ___ comprimido(s) por via oral a cada 12 horas (ou conforme prescrição), preferencialmente mantendo regularidade em relação à alimentação.",
                notes: "Repetir T4 Total / T4 Livre e TSH após 4 a 6 semanas, coletando sangue 4 a 6 horas após a dose da manhã.",
              },
            ],
            generalNotes: "Não suspender o uso sem reavaliação endocrinológica.",
          },
        },
        {
          title: "Trilostano Manipulado (HAC / Cushing)",
          docType: "rx_compounded",
          conditionTag: "HAC/Cushing",
          itemsJson: {
            formulas: [
              {
                activeIngredient: "Trilostano",
                concentration: "10 mg",
                pharmaceuticalForm: "Cápsula gelatinosa",
                vehicle: "Excipiente padrão q.s.p.",
                dosesPerDay: 2,
                durationDays: 30,
                extraMarginUnits: 2,
                posology:
                  "Administrar 1 cápsula por via oral a cada 12 horas, sempre junto ou imediatamente após a refeição.",
                notes:
                  "Suspender imediatamente e avisar se ocorrer letargia, anorexia, vômito ou diarreia.",
              },
            ],
            generalNotes:
              "Realizar coleta de Cortisol pós-Trilostano (4 a 6 horas após a cápsula da manhã) em 14 a 30 dias.",
          },
        },
        {
          title: "Metimazol Gel Transdérmico / Oral",
          docType: "rx_compounded",
          conditionTag: "Hipertireoidismo Felino",
          itemsJson: {
            formulas: [
              {
                activeIngredient: "Metimazol",
                concentration: "2,5 mg / 0,1 mL",
                pharmaceuticalForm: "Gel transdérmico em caneta dosadora (Lipoderm)",
                vehicle: "Base transdérmica PLO / Lipoderm q.s.p.",
                dosesPerDay: 2,
                durationDays: 30,
                extraMarginUnits: 0,
                posology:
                  "Aplicar 0,1 mL (1 clique) na face interna da orelha (pina auricular), alternando os lados a cada 12 horas. Utilizar luvas descartáveis ou dedeira na aplicação e higienizar o excesso antes da próxima dose.",
                notes: "Monitorar apetite, prurido facial e função renal + T4 Total em 21 dias.",
              },
            ],
            generalNotes: "Evitar contato direto sem luvas (gestantes não devem manipular o gel).",
          },
        },
        {
          title: "Painel Diagnóstico — Diabetes Mellitus",
          docType: "lab_order",
          conditionTag: "Diabetes Mellitus",
          itemsJson: {
            examCodes: [
              "GLUCOSE_LAB",
              "FRUCTOSAMINE_LAB",
              "URINALYSIS_UPC",
              "LIPID_PROFILE",
              "BIOCHEM_PANEL",
              "SYSTOLIC_BP_MEAS",
            ],
            clinicalIndication:
              "Investigação / acompanhamento de controle glicêmico, dislipidemia e comorbidades em Diabetes Mellitus.",
            generalNotes: "Enviar histórico recente de aplicação de insulina junto ao pedido.",
          },
        },
        {
          title: "Monitoramento Pós-Trilostano (HAC)",
          docType: "lab_order",
          conditionTag: "HAC/Cushing",
          itemsJson: {
            examCodes: [
              "CORTISOL_POST_TRILOSTANE",
              "BIOCHEM_PANEL",
              "SYSTOLIC_BP_MEAS",
              "URINALYSIS_UPC",
            ],
            postTrilostaneWindow: "4 a 6 horas após a administração da cápsula da manhã com alimento",
            clinicalIndication:
              "Monitoramento terapêutico de Hiperadrenocorticismo em uso de Trilostano.",
            generalNotes:
              "Confirmar com o Responsável Legal o horário exato em que a cápsula foi administrada antes da coleta.",
          },
        },
      ]);
      console.log("[seed] Created 7 endocrinology prescription/lab templates.");
    } else {
      console.log("[seed] Prescription templates already populated.");
    }

    // 5. Seed default clinical guidance blocks idempotently if table is empty
    const { ensureDefaultGuidanceBlocks } = await import(
      "../lib/guidance-blocks"
    );
    const insertedGuidanceBlocks = await ensureDefaultGuidanceBlocks(db);
    if (insertedGuidanceBlocks) {
      console.log("[seed] Created 6 default guidance blocks.");
    } else {
      console.log("[seed] Guidance blocks already populated.");
    }
  } finally {
    await queryClient.end();
  }
}

seed()
  .then(() => {
    console.log("[seed] Completed successfully.");
  })
  .catch((err) => {
    console.error("[seed] Failed:", err);
    process.exitCode = 1;
  });
