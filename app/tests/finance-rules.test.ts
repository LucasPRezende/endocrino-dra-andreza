import { describe, expect, it } from "vitest";
import {
  buildCompletionFinancialEntries,
  calculateDreSummary,
  calculateNextReturnDate,
  getBrasiliaMonthRange,
} from "@/lib/finance-rules";

const APPT_ID = "11111111-1111-4111-8111-111111111111";
const CLINIC_ID = "22222222-2222-4222-8222-222222222222";

describe("regras financeiras e de agenda (Sprint 2)", () => {
  describe("buildCompletionFinancialEntries", () => {
    it("consulta clínica normal gera receita consult e despesa room_fee pendente", () => {
      const paidAt = new Date("2026-05-10T15:00:00.000Z");
      const entries = buildCompletionFinancialEntries({
        appointmentId: APPT_ID,
        petName: "Thor",
        tutorName: "Maria",
        visitType: "first_consult",
        locationType: "clinic",
        clinicId: CLINIC_ID,
        clinicName: "Clínica Vet Sul",
        competenceDate: "2026-05-10",
        consultAmountCents: 35000,
        paymentStatus: "paid",
        paymentMethod: "pix",
        paidAt,
        roomFeeCents: 6000,
        waiveRoomFee: false,
        travelFeeCents: 0,
        fuelCents: 0,
        supplyCents: 0,
      });

      expect(entries).toHaveLength(2);
      expect(entries[0]).toMatchObject({
        appointmentId: APPT_ID,
        clinicId: CLINIC_ID,
        direction: "income",
        category: "consult",
        amountCents: 35000,
        status: "paid",
        competenceDate: "2026-05-10",
        dueDate: null,
        paidAt,
        paymentMethod: "pix",
      });
      expect(entries[1]).toMatchObject({
        appointmentId: APPT_ID,
        clinicId: CLINIC_ID,
        direction: "expense",
        category: "room_fee",
        amountCents: 6000,
        status: "pending",
        competenceDate: "2026-05-10",
        dueDate: null,
        paidAt: null,
      });
    });

    it("retorno gratuito (return_free, consult=0) em clínica parceira continua gerando room_fee pendente", () => {
      const entries = buildCompletionFinancialEntries({
        appointmentId: APPT_ID,
        petName: "Mel",
        tutorName: "Carlos",
        visitType: "return_free",
        locationType: "clinic",
        clinicId: CLINIC_ID,
        clinicName: "Clínica Central",
        competenceDate: "2026-05-12",
        consultAmountCents: 0,
        paymentStatus: "paid",
        paymentMethod: null,
        paidAt: null,
        roomFeeCents: 6000,
        waiveRoomFee: false,
        travelFeeCents: 0,
        fuelCents: 0,
        supplyCents: 0,
      });

      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        appointmentId: APPT_ID,
        clinicId: CLINIC_ID,
        direction: "expense",
        category: "room_fee",
        amountCents: 6000,
        status: "pending",
        competenceDate: "2026-05-12",
      });
    });

    it("isenção explícita (waiveRoomFee: true) gera room_fee com amountCents 0 e status waived", () => {
      const entries = buildCompletionFinancialEntries({
        appointmentId: APPT_ID,
        petName: "Mel",
        tutorName: "Carlos",
        visitType: "return_free",
        locationType: "clinic",
        clinicId: CLINIC_ID,
        clinicName: "Clínica Central",
        competenceDate: "2026-05-12",
        consultAmountCents: 0,
        paymentStatus: "paid",
        paymentMethod: null,
        paidAt: null,
        roomFeeCents: 6000,
        waiveRoomFee: true,
        travelFeeCents: 0,
        fuelCents: 0,
        supplyCents: 0,
      });

      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        appointmentId: APPT_ID,
        clinicId: CLINIC_ID,
        direction: "expense",
        category: "room_fee",
        amountCents: 0,
        status: "waived",
        competenceDate: "2026-05-12",
      });
    });

    it("atendimento domiciliar (home) nunca gera room_fee e gera travel_fee, fuel e supply", () => {
      const paidAt = new Date("2026-05-14T18:00:00.000Z");
      const entries = buildCompletionFinancialEntries({
        appointmentId: APPT_ID,
        petName: "Luna",
        tutorName: "Ana",
        visitType: "first_consult",
        locationType: "home",
        clinicId: CLINIC_ID,
        clinicName: "Ignorada",
        competenceDate: "2026-05-14",
        consultAmountCents: 40000,
        paymentStatus: "pending",
        paymentMethod: null,
        paidAt,
        roomFeeCents: 6000,
        waiveRoomFee: false,
        travelFeeCents: 8000,
        fuelCents: 3500,
        supplyCents: 1500,
      });

      expect(entries.some((e) => e.category === "room_fee")).toBe(false);
      expect(entries).toHaveLength(4);

      expect(entries.find((e) => e.category === "consult")).toMatchObject({
        clinicId: null,
        direction: "income",
        amountCents: 40000,
        status: "pending",
        dueDate: "2026-05-14",
      });
      expect(entries.find((e) => e.category === "travel_fee")).toMatchObject({
        clinicId: null,
        direction: "income",
        amountCents: 8000,
        status: "pending",
        dueDate: "2026-05-14",
      });
      expect(entries.find((e) => e.category === "fuel")).toMatchObject({
        clinicId: null,
        direction: "expense",
        amountCents: 3500,
        status: "paid",
      });
      expect(entries.find((e) => e.category === "supply")).toMatchObject({
        clinicId: null,
        direction: "expense",
        amountCents: 1500,
        status: "paid",
      });
    });

    it("rejeita centavos inválidos (negativos ou ponto flutuante)", () => {
      expect(() =>
        buildCompletionFinancialEntries({
          appointmentId: APPT_ID,
          petName: "Luna",
          tutorName: "Ana",
          visitType: "first_consult",
          locationType: "home",
          clinicId: null,
          clinicName: null,
          competenceDate: "2026-05-14",
          consultAmountCents: 100.5,
          paymentStatus: "paid",
          paymentMethod: "pix",
          paidAt: null,
          roomFeeCents: 0,
          waiveRoomFee: false,
          travelFeeCents: 0,
          fuelCents: 0,
          supplyCents: 0,
        }),
      ).toThrow();
    });
  });

  describe("calculateDreSummary", () => {
    it("soma valores em centavos exatos, ignora waived e diferencia netProfitCents de cashNetProfitCents", () => {
      const summary = calculateDreSummary("2026-05", [
        { direction: "income", category: "consult", amountCents: 35000, status: "paid" },
        { direction: "income", category: "travel_fee", amountCents: 8000, status: "pending" },
        { direction: "income", category: "package", amountCents: 5000, status: "waived" },
        { direction: "expense", category: "room_fee", amountCents: 6000, status: "pending" },
        { direction: "expense", category: "room_fee", amountCents: 6000, status: "paid" },
        { direction: "expense", category: "room_fee", amountCents: 6000, status: "waived" },
        { direction: "expense", category: "fuel", amountCents: 3500, status: "paid" },
        { direction: "expense", category: "supply", amountCents: 1500, status: "pending" },
      ]);

      expect(summary).toEqual({
        periodYm: "2026-05",
        grossRevenueCents: 43000,
        receivedRevenueCents: 35000,
        pendingRevenueCents: 8000,
        roomFeesCents: 12000,
        operationalCostsCents: 5000,
        totalExpensesCents: 17000,
        paidExpensesCents: 9500,
        pendingExpensesCents: 7500,
        netProfitCents: 26000,
        cashNetProfitCents: 25500,
      });
    });
  });

  describe("calculateNextReturnDate e getBrasiliaMonthRange", () => {
    it("calcula próxima data de retorno em UTC preservando virada de mês e ano bissexto", () => {
      expect(calculateNextReturnDate("2026-01-31", 30)).toBe("2026-03-02");
      expect(calculateNextReturnDate("2024-02-28", 2)).toBe("2024-03-01");
      expect(calculateNextReturnDate("2026-05-15T17:00:00.000Z", 15)).toBe(
        "2026-05-30",
      );
      expect(calculateNextReturnDate("2026-05-15", 0)).toBe("2026-05-15");

      expect(() => calculateNextReturnDate("2026-05-15", -1)).toThrow();
      expect(() => calculateNextReturnDate("data-invalida", 15)).toThrow();
    });

    it("calcula intervalo mensal de Brasília com offset -03:00 corretamente", () => {
      const feb2026 = getBrasiliaMonthRange("2026-02");
      expect(feb2026.startYmd).toBe("2026-02-01");
      expect(feb2026.endYmd).toBe("2026-02-28");
      expect(feb2026.startAt.toISOString()).toBe("2026-02-01T03:00:00.000Z");
      expect(feb2026.endAtExclusive.toISOString()).toBe(
        "2026-03-01T03:00:00.000Z",
      );

      const feb2024 = getBrasiliaMonthRange("2024-02");
      expect(feb2024.endYmd).toBe("2024-02-29");

      const dec2026 = getBrasiliaMonthRange("2026-12");
      expect(dec2026.startYmd).toBe("2026-12-01");
      expect(dec2026.endYmd).toBe("2026-12-31");
      expect(dec2026.endAtExclusive.toISOString()).toBe(
        "2027-01-01T03:00:00.000Z",
      );

      expect(() => getBrasiliaMonthRange("2026-13")).toThrow();
      expect(() => getBrasiliaMonthRange("2026-00")).toThrow();
    });
  });
});
