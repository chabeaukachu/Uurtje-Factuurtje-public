import { describe, it, expect } from "vitest";
import { createRequest, createResponse } from "node-mocks-http";
import { EventEmitter } from "events";
import { createApp } from "../../src/http/app";
import { createInMemoryStore } from "../../src/storage/memory";
import type { LLMClient } from "../../src/llm/client";
import type { DraftMode } from "../../src/llm/prompts";

class FakeLLM implements LLMClient {
  constructor(private readonly responder: (mode: DraftMode, user: string) => string) {}

  async call(args: { system: string; user: string }): Promise<string> {
    const normalized = args.user.toLowerCase();
    let mode: DraftMode = "quote";
    if (normalized.includes('"documenttype": "invoice"') || normalized.includes("concept-factuur")) {
      mode = "invoice";
    } else if (normalized.includes('"documenttype": "quote"') || normalized.includes("concept-offerte")) {
      mode = "quote";
    } else if (normalized.includes("factuur")) {
      mode = "invoice";
    }
    return this.responder(mode, args.user);
  }
}

const supplierPayload = {
  name: "Studio Oranje",
  address: { street: "Damrak 1", postalCode: "1012LG", city: "Amsterdam" },
  kvkNumber: "12345678",
  vatId: "NL123456789B01",
  iban: "NL00BANK0123456789",
  email: "info@studio-oranje.nl"
};

async function httpRequest(app: ReturnType<typeof createApp>, method: string, url: string, body?: any) {
  return new Promise<{ status: number; json: any }>((resolve, reject) => {
    const req = createRequest({
      method,
      url,
      body,
      headers: { "content-type": "application/json" }
    });
    const res = createResponse({ eventEmitter: EventEmitter });
    res.on("end", () => {
      try {
        resolve({ status: res.statusCode, json: res._getJSONData() });
      } catch (err) {
        reject(err);
      }
    });
    res.on("error", reject);
    app.handle(req, res);
  });
}

describe("HTTP API P1-T08 draft + confirm", () => {
  it("runs quote draft and confirm with PDF generation", async () => {
    const llm = new FakeLLM((mode) => {
      if (mode === "quote") {
        return JSON.stringify({
          documentType: "quote",
          rawInput: "Offerte schilderwerk woonkamer, 8 uur à 50 ex btw.",
          missingFields: [],
          customerName: "Klant BV",
          items: [{ description: "Schilderwerk", quantity: 8, unitPriceExcl: 50, vatRate: 21 }]
        });
      }
      return "{}";
    });
    const store = createInMemoryStore();
    const app = createApp({ llmClient: llm, store });

    await httpRequest(app, "POST", "/api/settings", supplierPayload);

    const draftRes = await httpRequest(app, "POST", "/api/quote/draft", {
      text: "Offerte schilderwerk woonkamer, 8 uur à 50 ex btw."
    });
    expect(draftRes.status).toBe(200);
    expect(draftRes.json.ok).toBe(true);
    expect(draftRes.json.mode).toBe("quote");

    const confirmRes = await httpRequest(app, "POST", "/api/quote/confirm", {
      quoteNumber: "O-2025-0001",
      date: "2025-05-22",
      customer: { name: "Klant BV" },
      items: [
        { description: "Schilderwerk", quantity: 8, unitPriceExcl: 50, vatRate: 21 },
        { description: "Materiaal", quantity: 1, unitPriceExcl: 100, vatRate: 21 }
      ],
      notes: "Bedankt voor de aanvraag."
    });

    expect(confirmRes.status).toBe(200);
    expect(confirmRes.json.ok).toBe(true);
    expect(confirmRes.json.quote.totals.totalIncl).toBeGreaterThan(0);
    expect(confirmRes.json.pdfBase64).toBeTruthy();
    expect(confirmRes.json.pdfBase64.length).toBeGreaterThan(100);
  });

  it("supports alias routes for quote draft and pdf", async () => {
    const llm = new FakeLLM((mode) => {
      if (mode === "quote") {
        return JSON.stringify({
          documentType: "quote",
          rawInput: "Offerte schilderwerk woonkamer.",
          missingFields: [],
          customerName: "Klant BV",
          items: [{ description: "Schilderwerk", quantity: 8, unitPriceExcl: 50, vatRate: 21 }]
        });
      }
      return "{}";
    });
    const store = createInMemoryStore();
    const app = createApp({ llmClient: llm, store });

    await httpRequest(app, "POST", "/api/settings", supplierPayload);

    const draftRes = await httpRequest(app, "POST", "/quote/draft", {
      text: "Offerte schilderwerk woonkamer."
    });
    expect(draftRes.status).toBe(200);
    expect(draftRes.json.ok).toBe(true);
    expect(draftRes.json.mode).toBe("quote");

    const confirmRes = await httpRequest(app, "POST", "/quote/pdf", {
      quoteNumber: "O-2025-0002",
      date: "2025-05-22",
      customer: { name: "Klant BV" },
      items: [{ description: "Schilderwerk", quantity: 8, unitPriceExcl: 50, vatRate: 21 }]
    });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.json.ok).toBe(true);
    expect(confirmRes.json.pdfBase64).toBeTruthy();
  });

  it("runs invoice draft and confirm with auto invoice number", async () => {
    const llm = new FakeLLM((mode) => {
      if (mode === "invoice") {
        return JSON.stringify({
          documentType: "invoice",
          rawInput: "Factuur schilderwerk woonkamer, 8 uur à 50 ex btw.",
          missingFields: [],
          customerName: "Klant BV",
          items: [{ description: "Schilderwerk", quantity: 8, unitPriceExcl: 50, vatRate: 21 }]
        });
      }
      return "{}";
    });
    const store = createInMemoryStore();
    const app = createApp({ llmClient: llm, store });

    await httpRequest(app, "POST", "/api/settings", supplierPayload);

    const draftRes = await httpRequest(app, "POST", "/api/invoice/draft", {
      text: "Factuur schilderwerk woonkamer, 8 uur à 50 ex btw."
    });
    expect(draftRes.status).toBe(200);
    expect(draftRes.json.ok).toBe(true);
    expect(draftRes.json.mode).toBe("invoice");

    const confirmRes = await httpRequest(app, "POST", "/api/invoice/confirm", {
      invoiceDate: "2025-05-22",
      dueDate: "2025-06-05",
      customer: { name: "Klant BV" },
      items: [
        { description: "Schilderwerk", quantity: 8, unitPriceExcl: 50, vatRate: 21 },
        { description: "Materiaal", quantity: 1, unitPriceExcl: 100, vatRate: 21 }
      ],
      notes: "Bedankt voor de opdracht."
    });

    expect(confirmRes.status).toBe(200);
    expect(confirmRes.json.ok).toBe(true);
    expect(confirmRes.json.invoice.invoiceNumber).toMatch(/^2025-/);
    expect(confirmRes.json.pdfBase64).toBeTruthy();
  });

  it("returns json_error for invalid LLM output", async () => {
    const llm = new FakeLLM(() => "not json");
    const app = createApp({ llmClient: llm });

    const res = await httpRequest(app, "POST", "/api/quote/draft", { text: "Offerte" });
    expect(res.status).toBe(400);
    expect(res.json.ok).toBe(false);
    expect(res.json.type).toBe("json_error");
  });

  it("maps llm errors to 502", async () => {
    const llm: LLMClient = {
      async call() {
        throw new Error("LLM down");
      }
    };
    const app = createApp({ llmClient: llm });

    const res = await httpRequest(app, "POST", "/api/quote/draft", { text: "Offerte" });
    expect(res.status).toBe(502);
    expect(res.json.type).toBe("llm_error");
  });

  it("rejects invalid quote confirm payloads with 400", async () => {
    const llm = new FakeLLM((mode) => {
      if (mode === "quote") {
        return JSON.stringify({
          documentType: "quote",
          rawInput: "Offerte",
          missingFields: [],
          customerName: "Klant BV",
          items: [{ description: "Werk", quantity: 1, unitPriceExcl: 10, vatRate: 21 }]
        });
      }
      return "{}";
    });
    const store = createInMemoryStore();
    const app = createApp({ llmClient: llm, store });

    await httpRequest(app, "POST", "/api/settings", supplierPayload);

    const res = await httpRequest(app, "POST", "/api/quote/confirm", {
      // invalid: missing items array
      quoteNumber: "O-2025-0001",
      date: "2025-05-22",
      customer: { name: "Klant BV" }
    });
    expect(res.status).toBe(400);
    expect(res.json.error).toBe("invalid_quote");
    expect(res.json.issues).toBeDefined();
  });

  it("rejects invalid invoice confirm payloads with 400", async () => {
    const llm = new FakeLLM((mode) => {
      if (mode === "invoice") {
        return JSON.stringify({
          documentType: "invoice",
          rawInput: "Factuur",
          missingFields: [],
          customerName: "Klant BV",
          items: [{ description: "Werk", quantity: 1, unitPriceExcl: 10, vatRate: 21 }]
        });
      }
      return "{}";
    });
    const store = createInMemoryStore();
    const app = createApp({ llmClient: llm, store });

    await httpRequest(app, "POST", "/api/settings", supplierPayload);

    const res = await httpRequest(app, "POST", "/api/invoice/confirm", {
      invoiceDate: "2025-05-22",
      customer: { name: "Klant BV" }
      // invalid: missing items
    });
    expect(res.status).toBe(400);
    expect(res.json.error).toBe("invalid_invoice");
    expect(res.json.issues).toBeDefined();
  });

  it("rejects confirm without settings", async () => {
    const llm = new FakeLLM(() =>
      JSON.stringify({
        documentType: "quote",
        rawInput: "Offerte",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 1, unitPriceExcl: 10, vatRate: 21 }]
      })
    );
    const app = createApp({ llmClient: llm });

    const res = await httpRequest(app, "POST", "/api/quote/confirm", {
      date: "2025-05-22",
      customer: { name: "Klant BV" },
      items: [{ description: "Werk", quantity: 1, unitPriceExcl: 10, vatRate: 21 }]
    });
    expect(res.status).toBe(400);
    expect(res.json.error).toBe("missing_settings");
  });
});
