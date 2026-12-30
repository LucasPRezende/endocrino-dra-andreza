import { describe, expect, it } from "vitest";
import {
  buildAppointmentConfirmationMessage,
  buildClinicSettlementMessage,
  buildGoogleMapsSearchUrl,
  buildReturnReminderMessage,
  buildWhatsAppLink,
} from "@/lib/whatsapp-templates";

describe("templates de WhatsApp e utilitários de comunicação", () => {
  describe("buildWhatsAppLink", () => {
    it("sanitiza telefone, adiciona DDI 55 e evita duplicação quando já existe", () => {
      expect(buildWhatsAppLink("(24) 99999-1234")).toBe(
        "https://wa.me/5524999991234",
      );
      expect(buildWhatsAppLink("024999991234")).toBe(
        "https://wa.me/5524999991234",
      );
      expect(buildWhatsAppLink("+55 (24) 99999-1234")).toBe(
        "https://wa.me/5524999991234",
      );
      expect(buildWhatsAppLink("2433445566")).toBe("https://wa.me/552433445566");
    });

    it("rejeita telefones inválidos ou vazios", () => {
      expect(buildWhatsAppLink(null)).toBeNull();
      expect(buildWhatsAppLink(undefined)).toBeNull();
      expect(buildWhatsAppLink("")).toBeNull();
      expect(buildWhatsAppLink("123456789")).toBeNull();
      expect(buildWhatsAppLink("sem-digitos")).toBeNull();
    });

    it("codifica mensagem UTF-8 corretamente na query string", () => {
      const msg = "Olá, Maria! Retorno do Thor às 14:30 — ação & atenção.";
      const url = buildWhatsAppLink("24999991234", msg);

      expect(url).toBe(
        `https://wa.me/5524999991234?text=${encodeURIComponent(msg)}`,
      );
      expect(decodeURIComponent(url!.split("?text=")[1])).toBe(msg);
    });
  });

  it("buildAppointmentConfirmationMessage formata data/hora em Brasília e inclui dados clínicos", () => {
    const msg = buildAppointmentConfirmationMessage({
      tutorName: "Mariana",
      petName: "Thor",
      scheduledAt: "2026-05-15T14:30:00-03:00",
      locationLabel: "Clínica Vet Sul — Volta Redonda",
      visitType: "glycemic_curve",
    });

    expect(msg).toContain("Olá, Mariana!");
    expect(msg).toContain("Thor (Curva glicêmica)");
    expect(msg).toContain("15/05/2026 às 14:30");
    expect(msg).toContain("Clínica Vet Sul — Volta Redonda");
    expect(msg).toContain("Andreza Moreira · CRMV-RJ 17386");
  });

  it("buildReturnReminderMessage formata YYYY-MM-DD para DD/MM/YYYY", () => {
    const msg = buildReturnReminderMessage({
      tutorName: "Carlos",
      petName: "Mel",
      nextReturnDate: "2026-06-20",
    });

    expect(msg).toContain("Carlos");
    expect(msg).toContain("Mel");
    expect(msg).toContain("20/06/2026");
    expect(msg).toContain("CRMV-RJ 17386");
  });

  it("buildClinicSettlementMessage formata período, contagem singular/plural e BRL", () => {
    const single = buildClinicSettlementMessage({
      clinicName: "Vet Barra",
      periodYm: "2026-05",
      consultsCount: 1,
      totalAmountCents: 6000,
    });
    expect(single).toContain("05/2026");
    expect(single).toContain("1 atendimento");
    expect(single).toContain("R$ 60,00");

    const multi = buildClinicSettlementMessage({
      clinicName: "Vet Sul",
      periodYm: "2026-05",
      consultsCount: 4,
      totalAmountCents: 24000,
    });
    expect(multi).toContain("4 atendimentos");
    expect(multi).toContain("R$ 240,00");
  });

  it("buildGoogleMapsSearchUrl codifica endereço e retorna null quando vazio", () => {
    expect(buildGoogleMapsSearchUrl(null)).toBeNull();
    expect(buildGoogleMapsSearchUrl("   ")).toBeNull();

    const url = buildGoogleMapsSearchUrl(
      "Av. Amaral Peixoto, 123 - Volta Redonda, RJ",
    );
    expect(url).toBe(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("Av. Amaral Peixoto, 123 - Volta Redonda, RJ")}`,
    );
  });
});
