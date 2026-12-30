import { describe, expect, it } from "vitest";
import { formatCentsToBrl, parseBrlToCents } from "@/lib/money";

describe("money utilities (centavos inteiros)", () => {
  it("converte strings e números BRL em centavos exatos", () => {
    expect(parseBrlToCents("60,00")).toBe(6000);
    expect(parseBrlToCents("R$ 1.250,50")).toBe(125050);
    expect(parseBrlToCents("60.5")).toBe(6050);
    expect(parseBrlToCents(60)).toBe(6000);
    expect(parseBrlToCents(19.99)).toBe(1999);
    expect(parseBrlToCents("0,00")).toBe(0);
    expect(parseBrlToCents("1.250")).toBe(125000);
    expect(parseBrlToCents("-15,25")).toBe(-1525);
  });

  it("rejeita entradas inválidas", () => {
    expect(() => parseBrlToCents("")).toThrow();
    expect(() => parseBrlToCents("abc")).toThrow();
    expect(() => parseBrlToCents(Number.NaN)).toThrow();
  });

  it("formata centavos inteiros para BRL", () => {
    expect(formatCentsToBrl(6000)).toBe("R$ 60,00");
    expect(formatCentsToBrl(125050)).toBe("R$ 1.250,50");
    expect(formatCentsToBrl(0)).toBe("R$ 0,00");
    expect(formatCentsToBrl(-50)).toBe("-R$ 0,50");
  });

  it("rejeita centavos não inteiros na formatação", () => {
    expect(() => formatCentsToBrl(12.5)).toThrow();
  });
});
