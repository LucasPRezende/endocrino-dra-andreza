import { describe, expect, it } from "vitest";
import {
  createFinancialEntrySchema,
  createSettlementSchema,
  updateSettlementSchema,
} from "@/lib/validators/finance";
import {
  completeAppointmentSchema,
  createAppointmentSchema,
  createScheduleBlockSchema,
} from "@/lib/validators/schedule";

const PET_ID = "11111111-1111-4111-8111-111111111111";
const CLINIC_ID = "22222222-2222-4222-8222-222222222222";

describe("Zod validators (Sprint 2 — Agenda e Financeiro)", () => {
  describe("createScheduleBlockSchema", () => {
    it("aceita bloco válido e converte opcionais vazios para null", () => {
      const homeBlock = createScheduleBlockSchema.parse({
        blockDate: "2026-05-20",
        startTime: "08:30",
        endTime: "12:00",
        city: "  Barra Mansa  ",
        locationType: "home",
        clinicId: "",
        notes: "   ",
      });

      expect(homeBlock).toEqual({
        blockDate: "2026-05-20",
        startTime: "08:30",
        endTime: "12:00",
        city: "Barra Mansa",
        locationType: "home",
        clinicId: null,
        notes: null,
      });
    });

    it("rejeita endTime <= startTime, data/hora inválidas e clínica sem clinicId", () => {
      expect(
        createScheduleBlockSchema.safeParse({
          blockDate: "2026-05-20",
          startTime: "14:00",
          endTime: "13:00",
          city: "Resende",
          locationType: "home",
        }).success,
      ).toBe(false);

      expect(
        createScheduleBlockSchema.safeParse({
          blockDate: "2026-02-30",
          startTime: "09:00",
          endTime: "10:00",
          city: "Resende",
          locationType: "home",
        }).success,
      ).toBe(false);

      expect(
        createScheduleBlockSchema.safeParse({
          blockDate: "2026-05-20",
          startTime: "25:00",
          endTime: "26:00",
          city: "Resende",
          locationType: "home",
        }).success,
      ).toBe(false);

      expect(
        createScheduleBlockSchema.safeParse({
          blockDate: "2026-05-20",
          startTime: "09:00",
          endTime: "12:00",
          city: "Volta Redonda",
          locationType: "clinic",
          clinicId: "",
        }).success,
      ).toBe(false);
    });
  });

  describe("createAppointmentSchema", () => {
    it("aceita agendamento válido com defaults e opcionais vazios -> null", () => {
      const parsed = createAppointmentSchema.parse({
        petId: PET_ID,
        locationType: "clinic",
        clinicId: CLINIC_ID,
        city: "Volta Redonda",
        addressOverride: "",
        scheduledAt: "2026-05-20T14:00:00-03:00",
        visitType: "first_consult",
        nextReturnDate: "",
        returnIntervalDays: "",
        notes: "",
      });

      expect(parsed).toEqual({
        petId: PET_ID,
        locationType: "clinic",
        clinicId: CLINIC_ID,
        city: "Volta Redonda",
        addressOverride: null,
        scheduledAt: "2026-05-20T14:00:00-03:00",
        durationMin: 60,
        visitType: "first_consult",
        nextReturnDate: null,
        returnIntervalDays: null,
        notes: null,
      });
    });

    it("rejeita clínica sem clinicId, scheduledAt sem timezone e durationMin float", () => {
      expect(
        createAppointmentSchema.safeParse({
          petId: PET_ID,
          locationType: "clinic",
          clinicId: null,
          city: "Volta Redonda",
          scheduledAt: "2026-05-20T14:00:00-03:00",
          visitType: "first_consult",
        }).success,
      ).toBe(false);

      expect(
        createAppointmentSchema.safeParse({
          petId: PET_ID,
          locationType: "home",
          city: "Volta Redonda",
          scheduledAt: "2026-05-20T14:00:00",
          visitType: "first_consult",
        }).success,
      ).toBe(false);

      expect(
        createAppointmentSchema.safeParse({
          petId: PET_ID,
          locationType: "home",
          city: "Volta Redonda",
          scheduledAt: "2026-05-20T14:00:00-03:00",
          durationMin: 45.5,
          visitType: "first_consult",
        }).success,
      ).toBe(false);
    });
  });

  describe("completeAppointmentSchema", () => {
    it("aceita payload válido com defaults e opcionais vazios -> null", () => {
      const parsed = completeAppointmentSchema.parse({
        consultAmountCents: 35000,
        paymentStatus: "paid",
        paymentMethod: "",
        returnIntervalDays: "30",
        nextReturnDate: "",
        notes: "",
      });

      expect(parsed).toEqual({
        consultAmountCents: 35000,
        paymentStatus: "paid",
        paymentMethod: null,
        waiveRoomFee: false,
        travelFeeCents: 0,
        fuelCents: 0,
        supplyCents: 0,
        returnIntervalDays: 30,
        nextReturnDate: null,
        notes: null,
      });
    });

    it("rejeita float ou negativo em todos os campos Cents", () => {
      const base = {
        consultAmountCents: 30000,
        paymentStatus: "paid" as const,
      };

      expect(
        completeAppointmentSchema.safeParse({
          ...base,
          consultAmountCents: 300.5,
        }).success,
      ).toBe(false);
      expect(
        completeAppointmentSchema.safeParse({
          ...base,
          consultAmountCents: -1,
        }).success,
      ).toBe(false);
      expect(
        completeAppointmentSchema.safeParse({
          ...base,
          roomFeeCents: 60.25,
        }).success,
      ).toBe(false);
      expect(
        completeAppointmentSchema.safeParse({
          ...base,
          travelFeeCents: -500,
        }).success,
      ).toBe(false);
      expect(
        completeAppointmentSchema.safeParse({
          ...base,
          fuelCents: 12.3,
        }).success,
      ).toBe(false);
      expect(
        completeAppointmentSchema.safeParse({
          ...base,
          supplyCents: -10,
        }).success,
      ).toBe(false);
    });
  });

  describe("createFinancialEntrySchema", () => {
    it("aceita lançamento válido e converte opcionais vazios -> null", () => {
      const parsed = createFinancialEntrySchema.parse({
        appointmentId: "",
        clinicId: "",
        direction: "expense",
        category: "fuel",
        description: "  Gasolina deslocamento Resende  ",
        amountCents: 8500,
        competenceDate: "2026-05-15",
        dueDate: "",
        paidAt: "",
        paymentMethod: "",
      });

      expect(parsed).toEqual({
        appointmentId: null,
        clinicId: null,
        direction: "expense",
        category: "fuel",
        description: "Gasolina deslocamento Resende",
        amountCents: 8500,
        status: "pending",
        competenceDate: "2026-05-15",
        dueDate: null,
        paidAt: null,
        paymentMethod: null,
      });
    });

    it("rejeita float/negativo em amountCents, data inválida e paidAt sem timezone", () => {
      expect(
        createFinancialEntrySchema.safeParse({
          direction: "income",
          category: "consult",
          description: "Consulta avulsa",
          amountCents: 150.75,
          competenceDate: "2026-05-15",
        }).success,
      ).toBe(false);

      expect(
        createFinancialEntrySchema.safeParse({
          direction: "income",
          category: "consult",
          description: "Consulta avulsa",
          amountCents: -100,
          competenceDate: "2026-05-15",
        }).success,
      ).toBe(false);

      expect(
        createFinancialEntrySchema.safeParse({
          direction: "income",
          category: "consult",
          description: "Consulta avulsa",
          amountCents: 15000,
          competenceDate: "2026-04-31",
        }).success,
      ).toBe(false);

      expect(
        createFinancialEntrySchema.safeParse({
          direction: "income",
          category: "consult",
          description: "Consulta avulsa",
          amountCents: 15000,
          competenceDate: "2026-05-15",
          paidAt: "2026-05-15T10:00:00",
        }).success,
      ).toBe(false);
    });
  });

  describe("createSettlementSchema e updateSettlementSchema", () => {
    it("valida clinicId, periodYm e status do repasse", () => {
      expect(
        createSettlementSchema.parse({
          clinicId: CLINIC_ID,
          periodYm: "2026-05",
        }),
      ).toEqual({ clinicId: CLINIC_ID, periodYm: "2026-05" });

      expect(updateSettlementSchema.parse({ status: "sent" })).toEqual({
        status: "sent",
      });
      expect(updateSettlementSchema.parse({ status: "paid" })).toEqual({
        status: "paid",
      });

      expect(
        createSettlementSchema.safeParse({
          clinicId: "nao-uuid",
          periodYm: "2026-05",
        }).success,
      ).toBe(false);

      expect(
        createSettlementSchema.safeParse({
          clinicId: CLINIC_ID,
          periodYm: "2026-13",
        }).success,
      ).toBe(false);

      expect(
        updateSettlementSchema.safeParse({ status: "cancelled" }).success,
      ).toBe(false);
    });
  });
});
