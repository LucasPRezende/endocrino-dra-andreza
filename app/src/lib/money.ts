/**
 * Utilitários monetários estritamente em centavos inteiros.
 * Nunca utiliza aritmética de ponto flutuante sobre valores em reais.
 */

/**
 * Converte uma string BRL (ex.: "60,00", "R$ 1.250,50", "60.5") ou número
 * para centavos inteiros, sem multiplicação imprecisa em ponto flutuante.
 */
export function parseBrlToCents(input: string | number): number {
  let raw: string;

  if (typeof input === "number") {
    if (!Number.isFinite(input)) {
      throw new Error(`Valor monetário numérico inválido: ${String(input)}`);
    }
    raw = input.toString();
    if (raw.includes("e") || raw.includes("E")) {
      raw = input.toFixed(2);
    }
  } else if (typeof input === "string") {
    raw = input;
  } else {
    throw new Error("Valor monetário deve ser string ou number.");
  }

  let cleaned = raw
    .replace(/R\$/gi, "")
    .replace(/[\s\u00A0]+/g, "")
    .trim();

  if (!cleaned) {
    throw new Error("Valor monetário vazio.");
  }

  let sign = 1;
  if (cleaned.startsWith("-")) {
    sign = -1;
    cleaned = cleaned.slice(1);
  } else if (cleaned.startsWith("+")) {
    cleaned = cleaned.slice(1);
  }

  if (!cleaned || !/^[0-9.,]+$/.test(cleaned) || !/\d/.test(cleaned)) {
    throw new Error(`Formato monetário inválido: "${raw}"`);
  }

  let intPart = "";
  let fracPart = "";

  const commaCount = (cleaned.match(/,/g) ?? []).length;
  const dotCount = (cleaned.match(/\./g) ?? []).length;

  if (commaCount > 1) {
    throw new Error(`Formato monetário inválido (múltiplas vírgulas): "${raw}"`);
  }

  if (commaCount === 1) {
    const [left, right] = cleaned.split(",");
    if (right.includes(".")) {
      throw new Error(`Formato monetário inválido: "${raw}"`);
    }
    intPart = left.replace(/\./g, "");
    fracPart = right;
  } else if (dotCount > 1) {
    intPart = cleaned.replace(/\./g, "");
    fracPart = "";
  } else if (dotCount === 1) {
    const [left, right] = cleaned.split(".");
    if (right.length === 3 && left !== "0" && left.length > 0) {
      intPart = `${left}${right}`;
      fracPart = "";
    } else {
      intPart = left;
      fracPart = right;
    }
  } else {
    intPart = cleaned;
    fracPart = "";
  }

  const normalizedInt = intPart === "" ? "0" : intPart;
  if (!/^\d+$/.test(normalizedInt) || (fracPart !== "" && !/^\d+$/.test(fracPart))) {
    throw new Error(`Formato monetário inválido: "${raw}"`);
  }

  const intValue = Number.parseInt(normalizedInt, 10);
  let fracValue = 0;

  if (fracPart.length === 1) {
    fracValue = Number.parseInt(fracPart, 10) * 10;
  } else if (fracPart.length === 2) {
    fracValue = Number.parseInt(fracPart, 10);
  } else if (fracPart.length > 2) {
    const baseTwoDigits = Number.parseInt(fracPart.slice(0, 2), 10);
    const roundUp = fracPart.charCodeAt(2) >= 53 ? 1 : 0; // '5' = 53
    fracValue = baseTwoDigits + roundUp;
  }

  const cents = sign * (intValue * 100 + fracValue);
  if (!Number.isSafeInteger(cents)) {
    throw new Error(`Valor em centavos fora do limite seguro: "${raw}"`);
  }

  return cents === 0 ? 0 : cents;
}

/**
 * Formata um inteiro em centavos para moeda BRL (ex.: 6000 -> "R$ 60,00").
 */
export function formatCentsToBrl(cents: number): string {
  if (!Number.isSafeInteger(cents)) {
    throw new Error(`Valor em centavos deve ser inteiro seguro: ${String(cents)}`);
  }

  const isNegative = cents < 0;
  const abs = Math.abs(cents);
  const reais = Math.floor(abs / 100);
  const centavos = String(abs % 100).padStart(2, "0");
  const reaisFormatted = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

  return `${isNegative ? "-" : ""}R$ ${reaisFormatted},${centavos}`;
}
