import { describe, expect, it } from "vitest";
import type { LabMarkerDTO } from "@/lib/api-types";
import {
  MARKER_CODES,
  MARKER_DEFINITIONS,
  MARKER_DEFINITION_BY_CODE,
  calculateInsulinDose,
  calculateMedicationDose,
  calculateObesityNutrition,
  isMarkerCode,
  summarizeGlycemicCurves,
} from "@/lib/clinical-domain";

function makeGlucoseMarker(
  id: string,
  measuredAt: string,
  valueNumeric: number,
  metaJson: Record<string, unknown> | null = null,
): LabMarkerDTO {
  return {
    id,
    labReportId: null,
    petId: "11111111-1111-4111-8111-111111111111",
    markerCode: "GLUCOSE",
    valueNumeric,
    unit: "mg/dL",
    measuredAt,
    metaJson,
    createdAt: measuredAt,
  };
}

describe("domínio clínico de Endocrinologia Veterinária (Sprint 3)", () => {
  describe("catálogo de marcadores (vet-endocrino-domain)", () => {
    it("contém exatamente os 17 MARKER_CODES e MARKER_DEFINITIONS com unidades padrão", () => {
      expect(MARKER_CODES).toHaveLength(17);
      expect(MARKER_DEFINITIONS).toHaveLength(17);

      const expectedUnits: Record<string, string> = {
        GLUCOSE: "mg/dL",
        FRUCTOSAMINE: "µmol/L",
        CHOLESTEROL: "mg/dL",
        TRIGLYCERIDES: "mg/dL",
        T4_TOTAL: "µg/dL",
        T4_FREE: "ng/dL",
        TSH: "ng/mL",
        CORTISOL_BASAL: "µg/dL",
        CORTISOL_4H: "µg/dL",
        CORTISOL_8H: "µg/dL",
        CORTISOL_POST_ACTH: "µg/dL",
        ALP: "U/L",
        ALT: "U/L",
        CREATININE: "mg/dL",
        SDMA: "µg/dL",
        SYSTOLIC_BP: "mmHg",
        WEIGHT: "kg",
      };

      expect(Object.keys(expectedUnits)).toHaveLength(17);
      for (const [code, unit] of Object.entries(expectedUnits)) {
        expect(isMarkerCode(code)).toBe(true);
        expect(MARKER_DEFINITION_BY_CODE[code as keyof typeof MARKER_DEFINITION_BY_CODE].unit).toBe(
          unit,
        );
      }

      expect(isMarkerCode("INVALID_CODE")).toBe(false);
    });
  });

  describe("summarizeGlycemicCurves", () => {
    it("agrupa sessões por data, calcula Nadir, Pico, Média, faixas (100-250) e extrai metadados", () => {
      const markers: LabMarkerDTO[] = [
        makeGlucoseMarker("m2", "2026-05-10T10:00:00-03:00", 180, {
          insulinType: "NPH",
          insulinDoseUi: 4.5,
          feedingTime: "07:30",
        }),
        makeGlucoseMarker("m1", "2026-05-10T08:00:00-03:00", 290, {
          insulinType: "NPH",
          insulinDoseUi: 4.5,
          feedingTime: "07:30",
        }),
        makeGlucoseMarker("m3", "2026-05-10T14:00:00-03:00", 85),
        makeGlucoseMarker("m4", "2026-05-10T18:00:00-03:00", 250),
        makeGlucoseMarker("m5", "2026-05-18T09:00:00-03:00", 140, {
          insulinType: "Glargina",
          insulinDoseUi: 2,
        }),
        {
          id: "other",
          labReportId: null,
          petId: "11111111-1111-4111-8111-111111111111",
          markerCode: "FRUCTOSAMINE",
          valueNumeric: 380,
          unit: "µmol/L",
          measuredAt: "2026-05-10T10:00:00-03:00",
          metaJson: null,
          createdAt: "2026-05-10T10:00:00-03:00",
        },
      ];

      const sessions = summarizeGlycemicCurves(markers);

      expect(sessions).toHaveLength(2);
      // Ordenado da sessão mais recente para a mais antiga
      expect(sessions[0].sessionDate).toBe("2026-05-18");
      expect(sessions[0].points).toHaveLength(1);

      const s = sessions[1];
      expect(s.sessionDate).toBe("2026-05-10");
      expect(s.points.map((p) => p.markerId)).toEqual(["m1", "m2", "m3", "m4"]);
      expect(s.nadir).toEqual({ value: 85, timeLabel: "14:00" });
      expect(s.peak).toEqual({ value: 290, timeLabel: "08:00" });
      // (290 + 180 + 85 + 250) / 4 = 805 / 4 = 201.25 -> 201.3
      expect(s.meanMgDl).toBe(201.3);
      expect(s.belowRangeCount).toBe(1); // 85
      expect(s.inRangeCount).toBe(2); // 180, 250
      expect(s.aboveRangeCount).toBe(1); // 290
      expect(s.targetMinMgDl).toBe(100);
      expect(s.targetMaxMgDl).toBe(250);
      expect(s.insulinType).toBe("NPH");
      expect(s.insulinDoseUi).toBe(4.5);
      expect(s.feedingTime).toBe("07:30");
    });

    it("rejeita faixa-alvo inválida", () => {
      expect(() => summarizeGlycemicCurves([], -10, 250)).toThrow();
      expect(() => summarizeGlycemicCurves([], 250, 100)).toThrow();
    });
  });

  describe("calculadoras clínicas", () => {
    it("calculateInsulinDose calcula dose exata e arredondamentos U-100 (0,5 UI e 1 UI) e U-40", () => {
      const res = calculateInsulinDose({ weightKg: 6.4, uiPerKg: 0.4 });
      expect(res).toEqual({
        exactUi: 2.56,
        rounded100UiHalfStep: 2.5,
        rounded100UiWhole: 3,
        rounded40Ui: 3,
      });

      const res2 = calculateInsulinDose({ weightKg: 5.5, uiPerKg: 0.5 });
      expect(res2).toEqual({
        exactUi: 2.75,
        rounded100UiHalfStep: 3,
        rounded100UiWhole: 3,
        rounded40Ui: 3,
      });

      expect(() =>
        calculateInsulinDose({ weightKg: 0, uiPerKg: 0.5 }),
      ).toThrow();
      expect(() =>
        calculateInsulinDose({ weightKg: 5, uiPerKg: -0.2 }),
      ).toThrow();
    });

    it("calculateMedicationDose calcula dose por tomada e dose diária", () => {
      expect(
        calculateMedicationDose({
          weightKg: 12.5,
          mgPerKg: 1.5,
          dosesPerDay: 2,
        }),
      ).toEqual({
        singleDoseMg: 18.75,
        dailyDoseMg: 37.5,
      });

      expect(() =>
        calculateMedicationDose({
          weightKg: -1,
          mgPerKg: 1,
          dosesPerDay: 2,
        }),
      ).toThrow();
    });

    it("calculateObesityNutrition calcula RER = 70 * peso^0.75, MER e gramas/dia", () => {
      const dogWeightLoss = calculateObesityNutrition({
        idealWeightKg: 10,
        species: "dog",
        goal: "weight_loss",
        kcalPerKgFood: 3200,
      });
      expect(dogWeightLoss).toEqual({
        rerKcal: 394,
        factor: 1.0,
        merKcal: 394,
        gramsPerDay: 123,
      });

      const dogMaintenance = calculateObesityNutrition({
        idealWeightKg: 10,
        species: "dog",
        goal: "maintenance",
      });
      expect(dogMaintenance).toEqual({
        rerKcal: 394,
        factor: 1.6,
        merKcal: 630,
        gramsPerDay: null,
      });

      const catWeightLoss = calculateObesityNutrition({
        idealWeightKg: 4,
        species: "cat",
        goal: "weight_loss",
        kcalPerKgFood: 3500,
      });
      // 70 * 4^0.75 = 197.99 -> 198; * 0.8 = 158.4 -> 158; 158000 / 3500 = 45.14 -> 45
      expect(catWeightLoss).toEqual({
        rerKcal: 198,
        factor: 0.8,
        merKcal: 158,
        gramsPerDay: 45,
      });

      const catMaintenance = calculateObesityNutrition({
        idealWeightKg: 4,
        species: "cat",
        goal: "maintenance",
      });
      expect(catMaintenance).toEqual({
        rerKcal: 198,
        factor: 1.2,
        merKcal: 238,
        gramsPerDay: null,
      });
    });
  });
});
