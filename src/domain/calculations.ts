import { LineItem, Money, VATRate, Totals, VatBreakdown } from "./models";

/**
 * Standard commercial rounding to 2 decimals.
 */
export function roundMoney(value: number): Money {
  return Math.round(value * 100) / 100;
}

/**
 * Computes the base amount (excl. VAT) for a line, rounded to 2 decimals.
 */
export function computeLineBase(line: LineItem): Money {
  return roundMoney(line.quantity * line.unitPriceExcl);
}

/**
 * Computes the VAT amount for a line using the rounded base.
 */
export function computeLineVat(line: LineItem): Money {
  const base = computeLineBase(line);
  if (line.vatRate === 0) {
    return 0;
  }
  return roundMoney(base * (line.vatRate / 100));
}

/**
 * Computes the total including VAT for a line.
 */
export function computeLineTotalIncl(line: LineItem): Money {
  const base = computeLineBase(line);
  const vat = computeLineVat(line);
  return roundMoney(base + vat);
}

/**
 * Groups lines by VAT rate and aggregates base and VAT amounts (all already rounded per line).
 */
export function computeVatBreakdown(lines: LineItem[]): VatBreakdown {
  const breakdownMap = new Map<VATRate, { base: Money; vat: Money }>();

  for (const line of lines) {
    const base = computeLineBase(line);
    const vat = computeLineVat(line);
    const current = breakdownMap.get(line.vatRate) ?? { base: 0 as Money, vat: 0 as Money };
    const nextBase = roundMoney(current.base + base);
    const nextVat = roundMoney(current.vat + vat);
    breakdownMap.set(line.vatRate, { base: nextBase, vat: nextVat });
  }

  return Array.from(breakdownMap.entries()).map(([rate, sums]) => ({
    rate,
    base: sums.base,
    vat: sums.vat
  }));
}

/**
 * Computes document totals based on rounded line amounts and VAT breakdown.
 */
export function computeTotals(lines: LineItem[]): Totals {
  if (lines.length === 0) {
    return {
      subtotalExcl: 0,
      totalVat: 0,
      totalIncl: 0,
      vatBreakdown: []
    };
  }

  const vatBreakdown = computeVatBreakdown(lines);
  const subtotalExcl = roundMoney(
    vatBreakdown.reduce((sum, bucket) => sum + bucket.base, 0 as Money)
  );
  const totalVat = roundMoney(vatBreakdown.reduce((sum, bucket) => sum + bucket.vat, 0 as Money));
  const totalIncl = roundMoney(subtotalExcl + totalVat);

  return {
    subtotalExcl,
    totalVat,
    totalIncl,
    vatBreakdown
  };
}

/**
 * Formats an invoice number as "YYYY-####" for sequences < 10000.
 * Sequences >= 10000 are returned without truncation (e.g., 2025-10000).
 * Throws for sequence <= 0.
 */
export function formatInvoiceNumber(params: { year: number; sequence: number }): string {
  const { year, sequence } = params;
  if (sequence <= 0) {
    throw new Error("Invoice sequence must be positive");
  }
  const padded =
    sequence < 10000 ? sequence.toString().padStart(4, "0") : sequence.toString();
  return `${year}-${padded}`;
}
