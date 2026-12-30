import { describe, expect, it } from "vitest";
import {
  createMarkersBatchSchema,
  upsertClinicalNoteSchema,
  verifyLabReportSchema,
} from "@/lib/validators/clinical";

const APPT_ID = "11111111-1111-4111-8111-111111111111";

describe("Zod validators clínicos (Sprint 3)", () => {
  describe("upsertClinicalNoteSchema", () => {
    it("aceita consulta SOAP completa com ECC 1-9, PAS 20-350, peso positivo e checklist", () => {
      const parsed = upsertClinicalNoteSchema.parse({
        appointmentId: APPT_ID,
        weightKg: 8.45,
        bcs1To9: 6,
        mcs: "normal",
        systolicBp: 140,
        anamnesisJson: {
          polyuria: true,
          polydipsia: true,
          notes: "  Polidipsia há 2 semanas  ",
        },
        physicalExamText: "",
        diagnosisTags: ["Diabetes Mellitus", "Obesidade / Síndrome Metabólica"],
        assessmentText: "Controle glicêmico em ajuste.",
        planText: "Manter NPH 4 UI BID e repetir curva em 14 dias.",
      });

      expect(parsed.weightKg).toBe(8.45);
      expect(parsed.bcs1To9).toBe(6);
      expect(parsed.systolicBp).toBe(140);
      expect(parsed.physicalExamText).toBeNull();
      expect(parsed.anamnesisJson?.polyuria).toBe(true);
      expect(parsed.anamnesisJson?.polyphagia).toBe(false);
      expect(parsed.anamnesisJson?.notes).toBe("Polidipsia há 2 semanas");
      expect(parsed.diagnosisTags).toEqual([
        "Diabetes Mellitus",
        "Obesidade / Síndrome Metabólica",
      ]);
    });

    it("rejeita ECC fora de 1-9, PAS fora de 20-350, peso <= 0 e appointmentId inválido", () => {
      expect(
        upsertClinicalNoteSchema.safeParse({
          appointmentId: APPT_ID,
          bcs1To9: 0,
        }).success,
      ).toBe(false);
      expect(
        upsertClinicalNoteSchema.safeParse({
          appointmentId: APPT_ID,
          bcs1To9: 10,
        }).success,
      ).toBe(false);
      expect(
        upsertClinicalNoteSchema.safeParse({
          appointmentId: APPT_ID,
          bcs1To9: 5.5,
        }).success,
      ).toBe(false);
      expect(
        upsertClinicalNoteSchema.safeParse({
          appointmentId: APPT_ID,
          systolicBp: 19,
        }).success,
      ).toBe(false);
      expect(
        upsertClinicalNoteSchema.safeParse({
          appointmentId: APPT_ID,
          systolicBp: 351,
        }).success,
      ).toBe(false);
      expect(
        upsertClinicalNoteSchema.safeParse({
          appointmentId: APPT_ID,
          weightKg: 0,
        }).success,
      ).toBe(false);
      expect(
        upsertClinicalNoteSchema.safeParse({
          appointmentId: "nao-uuid",
        }).success,
      ).toBe(false);
    });
  });

  describe("verifyLabReportSchema", () => {
    it("aceita marcadores revisados válidos e normaliza strings vazias para null", () => {
      const parsed = verifyLabReportSchema.parse({
        labName: "",
        examDate: "2026-05-14",
        markers: [
          {
            markerCode: "T4_TOTAL",
            valueNumeric: 1.2,
            measuredAt: "2026-05-14T10:00",
          },
          {
            markerCode: "GLUCOSE",
            valueNumeric: 185,
          },
        ],
      });

      expect(parsed.labName).toBeNull();
      expect(parsed.examDate).toBe("2026-05-14");
      expect(parsed.markers).toHaveLength(2);
    });

    it("rejeita valor negativo ou código de marcador inválido", () => {
      expect(
        verifyLabReportSchema.safeParse({
          markers: [{ markerCode: "GLUCOSE", valueNumeric: -1 }],
        }).success,
      ).toBe(false);

      expect(
        verifyLabReportSchema.safeParse({
          markers: [{ markerCode: "NAO_EXISTE", valueNumeric: 10 }],
        }).success,
      ).toBe(false);
    });
  });

  describe("createMarkersBatchSchema", () => {
    it("aceita lote de curva glicêmica com sessionMeta", () => {
      const parsed = createMarkersBatchSchema.parse({
        markers: [
          {
            markerCode: "GLUCOSE",
            valueNumeric: 210,
            measuredAt: "2026-05-14T08:00",
          },
          {
            markerCode: "GLUCOSE",
            valueNumeric: 120,
            measuredAt: "2026-05-14T14:00",
          },
        ],
        sessionMeta: {
          sessionDate: "2026-05-14",
          insulinType: "NPH",
          insulinDoseUi: 4.5,
          feedingTime: "07:30",
          notes: "",
        },
      });

      expect(parsed.markers).toHaveLength(2);
      expect(parsed.sessionMeta?.insulinType).toBe("NPH");
      expect(parsed.sessionMeta?.notes).toBeNull();
    });

    it("rejeita lote vazio ou data de medição inválida", () => {
      expect(
        createMarkersBatchSchema.safeParse({ markers: [] }).success,
      ).toBe(false);

      expect(
        createMarkersBatchSchema.safeParse({
          markers: [
            {
              markerCode: "GLUCOSE",
              valueNumeric: 150,
              measuredAt: "2026-02-30",
            },
          ],
        }).success,
      ).toBe(false);
    });
  });
});
