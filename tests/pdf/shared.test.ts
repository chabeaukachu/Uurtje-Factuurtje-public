import { describe, it, expect } from "vitest";
import { formatMoney, formatDate } from "../../src/pdf/shared";

describe("formatMoney", () => {
  it("formats euros with comma decimals and dot thousand separator", () => {
    expect(formatMoney(1234.5)).toBe("€ 1.234,50");
    expect(formatMoney(0)).toBe("€ 0,00");
    expect(formatMoney(12.3)).toBe("€ 12,30");
  });
});

describe("formatDate", () => {
  it("formats ISO date to dd-mm-yyyy", () => {
    expect(formatDate("2025-05-22")).toBe("22-05-2025");
  });

  it("falls back to input if not ISO-like", () => {
    expect(formatDate("05/22/2025")).toBe("05/22/2025");
  });
});
