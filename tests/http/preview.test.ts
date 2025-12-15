import { describe, it, expect, beforeEach } from "vitest";
import { createRequest, createResponse } from "node-mocks-http";
import { EventEmitter } from "events";
import { createApp } from "../../src/http/app";
import type { LLMClient } from "../../src/llm/client";
import type { AppStore } from "../../src/storage";

class FakeLLM implements LLMClient {
  async call(): Promise<string> {
    return "{}";
  }
}

const baseSettings = {
  name: "Studio Oranje",
  address: { street: "Damrak 1", postalCode: "1012LG", city: "Amsterdam" },
  kvkNumber: "12345678",
  vatId: "NL123456789B01",
  iban: "NL00BANK0123456789"
};

const quote = {
  id: "quote-1",
  documentType: "quote" as const,
  date: "2025-05-22",
  supplier: baseSettings,
  customer: { name: "Klant BV" },
  items: [{ description: "Werk", quantity: 1, unitPriceExcl: 100, vatRate: 21 }],
  totals: { subtotalExcl: 100, totalVat: 21, totalIncl: 121, vatBreakdown: [{ rate: 21, base: 100, vat: 21 }] },
  currency: "EUR",
  language: "nl",
  status: "sent",
  createdAt: "2025-05-22T10:00:00Z"
};

const invoice = {
  id: "invoice-1",
  invoiceNumber: "2025-0001",
  documentType: "invoice" as const,
  invoiceDate: "2025-05-22",
  supplier: baseSettings,
  customer: { name: "Klant BV" },
  items: [{ description: "Werk", quantity: 1, unitPriceExcl: 100, vatRate: 21 }],
  totals: { subtotalExcl: 100, totalVat: 21, totalIncl: 121, vatBreakdown: [{ rate: 21, base: 100, vat: 21 }] },
  currency: "EUR",
  language: "nl",
  status: "sent",
  createdAt: "2025-05-22T10:00:00Z"
};

function makeStore(overrides?: Partial<AppStore>): AppStore {
  return {
    getCompanySettings: () => baseSettings,
    setCompanySettings: () => undefined,
    nextInvoiceNumber: () => "2025-0001",
    listQuotes: () => [quote],
    listInvoices: () => [invoice],
    ...overrides
  };
}

function httpRequest(
  app: ReturnType<typeof createApp>,
  method: string,
  url: string,
  headers?: Record<string, string>
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = createRequest({
      method,
      url,
      headers
    });
    const res = createResponse({ eventEmitter: EventEmitter });
    res.on("end", () => {
      try {
        resolve({ status: res.statusCode, body: res._getData().toString() });
      } catch (err) {
        reject(err);
      }
    });
    res.on("error", reject);
    app.handle(req, res);
  });
}

const originalEnv = { ...process.env };

describe("HTML preview routes", () => {
  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  it("serves quote preview when enabled", async () => {
    process.env.UF_HTML_PREVIEW_ENABLED = "true";
    const app = createApp({ llmClient: new FakeLLM(), store: makeStore() });
    const res = await httpRequest(app, "GET", "/preview/quote/quote-1");
    expect(res.status).toBe(200);
    expect(res.body).toContain("Studio Oranje");
    expect(res.body).toContain("Klant BV");
    expect(res.body).toContain("Werk");
  });

  it("returns 404 when preview is disabled", async () => {
    delete process.env.UF_HTML_PREVIEW_ENABLED;
    const app = createApp({ llmClient: new FakeLLM(), store: makeStore() });
    const res = await httpRequest(app, "GET", "/preview/quote/quote-1");
    expect(res.status).toBe(404);
  });

  it("returns 404 for missing record", async () => {
    process.env.UF_HTML_PREVIEW_ENABLED = "true";
    const app = createApp({ llmClient: new FakeLLM(), store: makeStore({ listQuotes: () => [] }) });
    const res = await httpRequest(app, "GET", "/preview/quote/missing");
    expect(res.status).toBe(404);
  });

  it("enforces API key when configured", async () => {
    process.env.UF_HTML_PREVIEW_ENABLED = "true";
    process.env.UF_API_KEY = "secret";
    const app = createApp({ llmClient: new FakeLLM(), store: makeStore() });

    const noKey = await httpRequest(app, "GET", "/preview/quote/quote-1");
    expect(noKey.status).toBe(401);

    const wrongKey = await httpRequest(app, "GET", "/preview/quote/quote-1", { "x-api-key": "wrong" });
    expect(wrongKey.status).toBe(401);

    const ok = await httpRequest(app, "GET", "/preview/quote/quote-1", { "x-api-key": "secret" });
    expect(ok.status).toBe(200);
  });
});
