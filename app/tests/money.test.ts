import { describe, expect, it } from "vitest";
import { formatCentsToBrl, parseBrlToCents } from "@/lib/money";

describe("money utilities (centavos inteiros)", () => {
  it("converte edge cases BRL para centavos inteiros exatos", () => {
    expect(parseBrlToCents("R$ 1.250,50")).toBe(125050);
    expect(parseBrlToCents("60,00")).toBe(6000);
    expect(parseBrlToCents("0")).toBe(0);
    expect(parseBrlToCents("0,00")).toBe(0);
    expect(parseBrlToCents("-0")).toBe(0);
    expect(parseBrlToCents("R$\u00A02.000,05")).toBe(200005);
    expect(parseBrlToCents("60.5")).toBe(6050);
    expect(parseBrlToCents("1.250")).toBe(125000);
    expect(parseBrlToCents("10,999")).toBe(1100);
    expect(parseBrlToCents(19.99)).toBe(1999);
    expect(parseBrlToCents(0)).toBe(0);
  });

  it("suporta valores negativos explícitos em parseBrlToCents sem perder sinal", () => {
    expect(parseBrlToCents("-15,25")).toBe(-1525);
    expect(parseBrlToCents("-R$ 100,00")).toBe(-10000);
  });

  it("rejeita strings e números inválidos", () => {
    expect(() => parseBrlToCents("")).toThrow();
    expect(() => parseBrlToCents("   ")).toThrow();
    expect(() => parseBrlToCents("R$")).toThrow();
    expect(() => parseBrlToCents("-")).toThrow();
    expect(() => parseBrlToCents("abc")).toThrow();
    expect(() => parseBrlToCents("12,34,56")).toThrow();
    expect(() => parseBrlToCents("12,34.56")).toThrow();
    expect(() => parseBrlToCents(Number.NaN)).toThrow();
    expect(() => parseBrlToCents(Number.POSITIVE_INFINITY)).toThrow();
    expect(() => parseBrlToCents(Number.NEGATIVE_INFINITY)).toThrow();
  });

  it("formata centavos inteiros para BRL corretamente", () => {
    expect(formatCentsToBrl(0)).toBe("R$ 0,00");
    expect(formatCentsToBrl(6000)).toBe("R$ 60,00");
    expect(formatCentsToBrl(125050)).toBe("R$ 1.250,50");
    expect(formatCentsToBrl(1000000)).toBe("R$ 10.000,00");
    expect(formatCentsToBrl(-50)).toBe("-R$ 0,50");
  });

  it("rejeita centavos não inteiros ou fora do limite seguro em formatCentsToBrl", () => {
    expect(() => formatCentsToBrl(12.5)).toThrow();
    expect(() => formatCentsToBrl(Number.NaN)).toThrow();
    expect(() => formatCentsToBrl(Number.POSITIVE_INFINITY)).toThrow();
  });
});
