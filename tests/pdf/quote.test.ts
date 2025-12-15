import { describe, it, expect, vi } from "vitest";
import { generateQuotePdf } from "../../src/pdf/quote";
import * as shared from "../../src/pdf/shared";
import { computeTotals } from "../../src/domain/calculations";
import type { Quote } from "../../src/domain/models";

const makeQuoteFixture = (): Quote => {
  const items = [
    { description: "Schilderwerk woonkamer", quantity: 8, unitPriceExcl: 50, vatRate: 21 },
    { description: "Materiaal", quantity: 1, unitPriceExcl: 100, vatRate: 21 },
    { description: "Reiskosten", quantity: 1, unitPriceExcl: 25, vatRate: 9 }
  ];
  const totals = computeTotals(items);
  return {
    id: "quote-1",
    documentType: "quote",
    quoteNumber: "O-2025-0001",
    date: "2025-05-22",
    expiryDate: "2025-06-21",
    supplier: {
      name: "Studio Oranje",
      address: { street: "Damrak 1", postalCode: "1012LG", city: "Amsterdam" },
      kvkNumber: "12345678",
      vatId: "NL123456789B01",
      iban: "NL00BANK0123456789",
      email: "info@studio-oranje.nl"
    },
    customer: {
      name: "Klant BV",
      address: { street: "Lange Straat 5", postalCode: "2000AA", city: "Haarlem" },
      email: "facturatie@klant.nl"
    },
    items,
    totals,
    currency: "EUR",
    language: "nl",
    reference: "Project X",
    notes: "Bedankt voor de aanvraag.",
    legalNotes: ["Dit is een concept, geen factuur."],
    status: "draft",
    createdAt: "2025-05-22T10:00:00Z"
  };
};

describe("generateQuotePdf", () => {
  it("generates a PDF buffer for a quote", async () => {
    const quote = makeQuoteFixture();
    const spy = vi.spyOn(shared, "createPdfBuffer").mockResolvedValue(Buffer.from("pdf"));
    await generateQuotePdf(quote);
    expect(spy).toHaveBeenCalledTimes(1);
    const docDef = spy.mock.calls[0][0];
    expect(docDef.footer.text).toContain("AI Factuur-Assistent");
    spy.mockRestore();
  });

  it("applies branding overrides when provided", async () => {
    const quote = makeQuoteFixture();
    quote.supplier.accentColor = "#ff6600";
    quote.supplier.footerNote = "Bedankt voor uw opdracht.";
    quote.supplier.logoUrl = "https://example.com/logo.png";
    const spy = vi.spyOn(shared, "createPdfBuffer").mockResolvedValue(Buffer.from("pdf"));
    await generateQuotePdf(quote);
    const docDef = spy.mock.calls[0][0];
    expect(docDef.styles.tableHeader.color).toBe("#ff6600");
    expect(docDef.footer.text).toContain("Bedankt voor uw opdracht.");
    expect(JSON.stringify(docDef.content)).toContain("Logo: https://example.com/logo.png");
    spy.mockRestore();
  });
});
