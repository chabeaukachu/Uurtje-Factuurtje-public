import { describe, it, expect } from "vitest";
import { parseDraftInvoice, parseDraftQuote } from "../../src/llm/schema";
import { DraftQuoteFromLLM, DraftInvoiceFromLLM } from "../../src/llm/types";

describe("DraftQuoteFromLLM schema", () => {
  it("parses a valid quote draft", () => {
    const payload: DraftQuoteFromLLM = {
      documentType: "quote",
      rawInput: "Nieuwe offerte voor schilderwerk.",
      missingFields: [],
      customerName: "Klant BV",
      items: [
        {
          description: "Schilderwerk",
          quantity: 2,
          unitPriceExcl: 50,
          vatRate: 21
        }
      ]
    };
    const parsed = parseDraftQuote(payload);
    expect(parsed.documentType).toBe("quote");
    expect(parsed.items).toHaveLength(1);
  });

  it("rejects unknown fields because of strict schema", () => {
    const payload = {
      documentType: "quote",
      rawInput: "Test",
      missingFields: [],
      customerName: "Klant BV",
      items: [{ description: "Werk", quantity: 1, unitPriceExcl: 10, vatRate: 21 }],
      weirdField: "x"
    };
    expect(() => parseDraftQuote(payload)).toThrow();
  });

  it("rejects invalid vatRate", () => {
    const payload = {
      documentType: "quote",
      rawInput: "Test",
      missingFields: [],
      customerName: "Klant BV",
      items: [{ description: "Werk", quantity: 1, unitPriceExcl: 10, vatRate: 6 }]
    };
    expect(() => parseDraftQuote(payload)).toThrow();
  });

  it("rejects empty items array", () => {
    const payload = {
      documentType: "quote",
      rawInput: "Test",
      missingFields: [],
      customerName: "Klant BV",
      items: []
    };
    expect(() => parseDraftQuote(payload)).toThrow();
  });
});

describe("DraftInvoiceFromLLM schema", () => {
  it("parses a valid invoice draft", () => {
    const payload: DraftInvoiceFromLLM = {
      documentType: "invoice",
      rawInput: "Factuur voor schilderwerk.",
      missingFields: [],
      customerName: "Klant BV",
      items: [
        {
          description: "Schilderwerk",
          quantity: 3,
          unitPriceExcl: 100,
          vatRate: 21
        }
      ],
      invoiceDate: "2025-05-22",
      dueDate: "2025-06-05",
      paymentTermsNotes: "Betaling binnen 14 dagen"
    };
    const parsed = parseDraftInvoice(payload);
    expect(parsed.documentType).toBe("invoice");
    expect(parsed.items[0].vatRate).toBe(21);
  });

  it("rejects missing customerName", () => {
    const payload = {
      documentType: "invoice",
      rawInput: "Factuur",
      missingFields: [],
      items: [{ description: "Werk", quantity: 1, unitPriceExcl: 10, vatRate: 21 }]
    };
    expect(() => parseDraftInvoice(payload)).toThrow();
  });
});

describe("Draft missingFields and clarificationQuestions", () => {
  it("preserves missingFields and clarificationQuestions", () => {
    const payload: DraftQuoteFromLLM = {
      documentType: "quote",
      rawInput: "Test",
      missingFields: ["customer.email", "items[0].description"],
      clarificationQuestions: ["Wat is het klant e-mailadres?", "Klopt de omschrijving?"],
      customerName: "Klant BV",
      items: [{ description: "Werk", quantity: 1, unitPriceExcl: 10, vatRate: 21 }]
    };
    const parsed = parseDraftQuote(payload);
    expect(parsed.missingFields).toEqual(["customer.email", "items[0].description"]);
    expect(parsed.clarificationQuestions).toEqual([
      "Wat is het klant e-mailadres?",
      "Klopt de omschrijving?"
    ]);
  });
});
