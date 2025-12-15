import { describe, it, expect, vi } from "vitest";
import { generateInvoicePdf } from "../../src/pdf/invoice";
import * as shared from "../../src/pdf/shared";
import { computeTotals } from "../../src/domain/calculations";
import type { Invoice } from "../../src/domain/models";

const makeInvoiceFixture = (): Invoice => {
  const items = [
    { description: "Schilderwerk woonkamer", quantity: 8, unitPriceExcl: 50, vatRate: 21 },
    { description: "Materiaal", quantity: 1, unitPriceExcl: 100, vatRate: 21 },
    { description: "Reiskosten", quantity: 1, unitPriceExcl: 25, vatRate: 9 },
    { description: "Vrijstelling", quantity: 1, unitPriceExcl: 10, vatRate: 0 }
  ];
  const totals = computeTotals(items);
  return {
    id: "invoice-1",
    invoiceNumber: "2025-0001",
    documentType: "invoice",
    invoiceDate: "2025-05-22",
    dueDate: "2025-06-05",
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
    relatedQuoteId: "quote-1",
    notes: "Betaling binnen 14 dagen. Bedankt voor de opdracht.",
    legalNotes: ["Betalen voor de vervaldatum.", "Geen contante betalingen."],
    status: "sent",
    createdAt: "2025-05-22T10:00:00Z"
  };
};

describe("generateInvoicePdf", () => {
  it("generates a PDF buffer for an invoice", async () => {
    const invoice = makeInvoiceFixture();
    const spy = vi.spyOn(shared, "createPdfBuffer").mockResolvedValue(Buffer.from("pdf"));
    await generateInvoicePdf(invoice);
    expect(spy).toHaveBeenCalledTimes(1);
    const docDef = spy.mock.calls[0][0];
    expect(docDef.footer.text).toContain("AI Factuur-Assistent");
    spy.mockRestore();
  });

  it("uses accent color and footer note overrides when present", async () => {
    const invoice = makeInvoiceFixture();
    invoice.supplier.accentColor = "#0088ff";
    invoice.supplier.footerNote = "Eigen footer.";
    const spy = vi.spyOn(shared, "createPdfBuffer").mockResolvedValue(Buffer.from("pdf"));
    await generateInvoicePdf(invoice);
    const docDef = spy.mock.calls[0][0];
    expect(docDef.styles.tableHeader.color).toBe("#0088ff");
    expect(docDef.footer.text).toContain("Eigen footer.");
    spy.mockRestore();
  });
});
