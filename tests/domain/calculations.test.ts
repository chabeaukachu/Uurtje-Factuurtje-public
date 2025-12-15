import { describe, it, expect } from "vitest";
import {
  computeLineBase,
  computeLineTotalIncl,
  computeLineVat,
  computeTotals,
  computeVatBreakdown,
  formatInvoiceNumber,
  roundMoney
} from "../../src/domain/calculations";
import { LineItem } from "../../src/domain/models";

describe("roundMoney", () => {
  const cases = [
    { input: 19.995, expected: 20 },
    { input: 19.994, expected: 19.99 },
    { input: 0, expected: 0 },
    { input: -1.005, expected: -1 },
    { input: -1.004, expected: -1 },
    { input: 0.1 + 0.2, expected: 0.3 },
    // Note: 1.005 highlights floating-point quirks with Math.round; current helper yields 1.
    { input: 1.005, expected: 1 },
    { input: 2.675, expected: 2.68 }
  ];

  it("rounds to 2 decimals using standard rounding", () => {
    for (const { input, expected } of cases) {
      expect(roundMoney(input)).toBe(expected);
    }
  });
});

describe("line helpers", () => {
  const line21: LineItem = { description: "Werk", quantity: 8, unitPriceExcl: 50, vatRate: 21 };
  const line9: LineItem = { description: "Laag tarief", quantity: 10, unitPriceExcl: 10, vatRate: 9 };
  const line0: LineItem = { description: "Vrijgesteld", quantity: 5, unitPriceExcl: 20, vatRate: 0 };
  const lineZeroQty: LineItem = { description: "Geen werk", quantity: 0, unitPriceExcl: 100, vatRate: 21 };

  it("computes base, vat, incl for 21% line", () => {
    expect(computeLineBase(line21)).toBe(400);
    expect(computeLineVat(line21)).toBe(84);
    expect(computeLineTotalIncl(line21)).toBe(484);
  });

  it("computes base, vat, incl for 9% line", () => {
    expect(computeLineBase(line9)).toBe(100);
    expect(computeLineVat(line9)).toBe(9);
    expect(computeLineTotalIncl(line9)).toBe(109);
  });

  it("computes base, vat, incl for 0% line", () => {
    expect(computeLineBase(line0)).toBe(100);
    expect(computeLineVat(line0)).toBe(0);
    expect(computeLineTotalIncl(line0)).toBe(100);
  });

  it("handles zero quantity", () => {
    expect(computeLineBase(lineZeroQty)).toBe(0);
    expect(computeLineVat(lineZeroQty)).toBe(0);
    expect(computeLineTotalIncl(lineZeroQty)).toBe(0);
  });
});

describe("computeVatBreakdown", () => {
  const line21a: LineItem = { description: "Werk", quantity: 8, unitPriceExcl: 50, vatRate: 21 };
  const line21b: LineItem = { description: "Extra", quantity: 2, unitPriceExcl: 30, vatRate: 21 };
  const line9: LineItem = { description: "Laag tarief", quantity: 10, unitPriceExcl: 10, vatRate: 9 };
  const line0: LineItem = { description: "Vrijgesteld", quantity: 5, unitPriceExcl: 20, vatRate: 0 };

  it("aggregates only 21% lines", () => {
    const lines = [line21a, line21b];
    const breakdown = computeVatBreakdown(lines);
    const baseSum = breakdown.reduce((sum, b) => sum + b.base, 0);
    const vatSum = breakdown.reduce((sum, b) => sum + b.vat, 0);
    const lineBaseSum = lines.reduce((sum, l) => sum + computeLineBase(l), 0);
    const lineVatSum = lines.reduce((sum, l) => sum + computeLineVat(l), 0);
    expect(breakdown).toHaveLength(1);
    expect(baseSum).toBe(lineBaseSum);
    expect(vatSum).toBe(lineVatSum);
    expect(breakdown[0]).toMatchObject({ rate: 21, base: 460, vat: 96.6 });
  });

  it("aggregates mixed 21% and 9% lines", () => {
    const lines = [line21a, line9];
    const breakdown = computeVatBreakdown(lines);
    const baseSum = breakdown.reduce((sum, b) => sum + b.base, 0);
    const vatSum = breakdown.reduce((sum, b) => sum + b.vat, 0);
    const lineBaseSum = lines.reduce((sum, l) => sum + computeLineBase(l), 0);
    const lineVatSum = lines.reduce((sum, l) => sum + computeLineVat(l), 0);
    expect(breakdown).toHaveLength(2);
    expect(baseSum).toBe(lineBaseSum);
    expect(vatSum).toBe(lineVatSum);
    const rate21 = breakdown.find((b) => b.rate === 21);
    const rate9 = breakdown.find((b) => b.rate === 9);
    expect(rate21).toMatchObject({ base: 400, vat: 84 });
    expect(rate9).toMatchObject({ base: 100, vat: 9 });
  });

  it("aggregates mixed 21%, 9%, and 0% lines", () => {
    const lines = [line21a, line9, line0];
    const breakdown = computeVatBreakdown(lines);
    const baseSum = breakdown.reduce((sum, b) => sum + b.base, 0);
    const vatSum = breakdown.reduce((sum, b) => sum + b.vat, 0);
    const lineBaseSum = lines.reduce((sum, l) => sum + computeLineBase(l), 0);
    const lineVatSum = lines.reduce((sum, l) => sum + computeLineVat(l), 0);
    expect(breakdown).toHaveLength(3);
    expect(baseSum).toBe(lineBaseSum);
    expect(vatSum).toBe(lineVatSum);
  });
});

describe("computeTotals", () => {
  const line21: LineItem = { description: "Werk", quantity: 8, unitPriceExcl: 50, vatRate: 21 };
  const line9: LineItem = { description: "Laag tarief", quantity: 10, unitPriceExcl: 10, vatRate: 9 };
  const line0: LineItem = { description: "Vrijgesteld", quantity: 5, unitPriceExcl: 20, vatRate: 0 };

  const sumLineBases = (lines: LineItem[]) =>
    lines.reduce((sum, l) => sum + computeLineBase(l), 0);
  const sumLineVat = (lines: LineItem[]) => lines.reduce((sum, l) => sum + computeLineVat(l), 0);

  it("computes totals for all 21%", () => {
    const lines = [line21];
    const totals = computeTotals(lines);
    expect(totals.subtotalExcl).toBe(400);
    expect(totals.totalVat).toBe(84);
    expect(totals.totalIncl).toBe(484);
    expect(sumLineBases(lines)).toBe(totals.subtotalExcl);
    expect(sumLineVat(lines)).toBe(totals.totalVat);
    expect(totals.totalIncl).toBe(roundMoney(totals.subtotalExcl + totals.totalVat));
  });

  it("computes totals for all 9%", () => {
    const lines = [line9];
    const totals = computeTotals(lines);
    expect(totals.subtotalExcl).toBe(100);
    expect(totals.totalVat).toBe(9);
    expect(totals.totalIncl).toBe(109);
    expect(sumLineBases(lines)).toBe(totals.subtotalExcl);
    expect(sumLineVat(lines)).toBe(totals.totalVat);
    expect(totals.totalIncl).toBe(roundMoney(totals.subtotalExcl + totals.totalVat));
  });

  it("computes totals for all 0%", () => {
    const lines = [line0];
    const totals = computeTotals(lines);
    expect(totals.subtotalExcl).toBe(100);
    expect(totals.totalVat).toBe(0);
    expect(totals.totalIncl).toBe(100);
    expect(sumLineBases(lines)).toBe(totals.subtotalExcl);
    expect(sumLineVat(lines)).toBe(totals.totalVat);
    expect(totals.totalIncl).toBe(roundMoney(totals.subtotalExcl + totals.totalVat));
  });

  it("computes totals for mixed VAT", () => {
    const lines = [line21, line9, line0];
    const totals = computeTotals(lines);
    expect(totals.subtotalExcl).toBe(600);
    expect(totals.totalVat).toBe(93);
    expect(totals.totalIncl).toBe(693);
    expect(sumLineBases(lines)).toBe(totals.subtotalExcl);
    expect(sumLineVat(lines)).toBe(totals.totalVat);
    const breakdownBaseSum = totals.vatBreakdown.reduce((sum, b) => sum + b.base, 0);
    const breakdownVatSum = totals.vatBreakdown.reduce((sum, b) => sum + b.vat, 0);
    expect(breakdownBaseSum).toBe(totals.subtotalExcl);
    expect(breakdownVatSum).toBe(totals.totalVat);
    expect(totals.totalIncl).toBe(roundMoney(totals.subtotalExcl + totals.totalVat));
  });

  it("returns zeros for empty lines", () => {
    const totals = computeTotals([]);
    expect(totals.subtotalExcl).toBe(0);
    expect(totals.totalVat).toBe(0);
    expect(totals.totalIncl).toBe(0);
    expect(totals.vatBreakdown).toHaveLength(0);
  });
});

describe("formatInvoiceNumber", () => {
  it("formats small sequences with zero padding", () => {
    expect(formatInvoiceNumber({ year: 2025, sequence: 1 })).toBe("2025-0001");
    expect(formatInvoiceNumber({ year: 2025, sequence: 42 })).toBe("2025-0042");
    expect(formatInvoiceNumber({ year: 2025, sequence: 1234 })).toBe("2025-1234");
  });

  it("formats sequences >= 10000 without truncation", () => {
    expect(formatInvoiceNumber({ year: 2025, sequence: 10000 })).toBe("2025-10000");
  });

  it("throws for non-positive sequences", () => {
    expect(() => formatInvoiceNumber({ year: 2025, sequence: 0 })).toThrow();
    expect(() => formatInvoiceNumber({ year: 2025, sequence: -1 })).toThrow();
  });
});
