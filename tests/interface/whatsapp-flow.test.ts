import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createWhatsAppFlow } from "../../src/interface/whatsapp-flow";
import type { DraftService } from "../../src/llm/service";
import type { AppStore } from "../../src/storage";
import type { WhatsAppSender } from "../../src/interface/whatsapp-sender";

vi.mock("../../src/pdf/quote", () => ({
  generateQuotePdf: vi.fn(async () => Buffer.from("quote-pdf"))
}));

vi.mock("../../src/pdf/invoice", () => ({
  generateInvoicePdf: vi.fn(async () => Buffer.from("invoice-pdf"))
}));

const sampleSettings = {
  name: "Studio Oranje",
  address: { street: "Damrak 1", postalCode: "1012LG", city: "Amsterdam" },
  kvkNumber: "12345678",
  vatId: "NL123456789B01",
  iban: "NL00BANK0123456789"
};

function createStore(hasSettings = true): AppStore {
  let settings = hasSettings ? sampleSettings : undefined;
  return {
    getCompanySettings: () => settings,
    setCompanySettings: (s) => {
      settings = s;
    },
    nextInvoiceNumber: () => "2025-0001",
    saveQuote: vi.fn(),
    saveInvoice: vi.fn()
  };
}

class FakeDraftService implements DraftService {
  constructor(
    private readonly responder: (mode: "quote" | "invoice", text: string) => any,
    public modelHint?: string
  ) {}
  async createDraft(mode: "quote" | "invoice", text: string) {
    return this.responder(mode, text);
  }
}

class FakeSender implements WhatsAppSender {
  public sent: { to: string; body: string }[] = [];
  async sendText(msg: { to: string; body: string }) {
    this.sent.push(msg);
    return { success: true, messageId: "wamid.test" };
  }
}

class FailingSender implements WhatsAppSender {
  public sent: { to: string; body: string }[] = [];
  async sendText(msg: { to: string; body: string }) {
    this.sent.push(msg);
    return { success: false, errorMessage: "fail" };
  }
}

const originalEnv = { ...process.env };

beforeEach(() => {
  process.env = { ...originalEnv };
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("whatsapp-flow", () => {
  it("serves help/menu when greeted in idle", async () => {
    const sender = new FakeSender();
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: true,
      mode: "quote" as const,
      draft: {
        documentType: "quote",
        rawInput: "offerte test",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 2, unitPriceExcl: 50, vatRate: 21 }]
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });

    const res = await flow.handleIncoming({ from: "316123", text: "hoi" });
    expect(res.state).toBe("select_document_type");
    expect(res.message.toLowerCase()).toContain("assistent");
    expect(res.message.toLowerCase()).toContain("offerte");
    expect(res.message.toLowerCase()).toContain("factuur");
  });

  it("sends template when only 'offerte' is provided", async () => {
    const sender = new FakeSender();
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: true,
      mode: "quote" as const,
      draft: {
        documentType: "quote",
        rawInput: "offerte",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 1, unitPriceExcl: 10, vatRate: 21 }]
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });

    const res = await flow.handleIncoming({ from: "316123", text: "offerte" });
    expect(res.state).toBe("collect_details");
    expect(res.message.toLowerCase()).toContain("vereist");
    expect(res.message.toLowerCase()).toContain("voorbeeld");
    expect(sender.sent[0]?.body.toLowerCase()).toContain("items");
  });

  it("sends template when only 'factuur maken' is provided", async () => {
    const sender = new FakeSender();
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: true,
      mode: "invoice" as const,
      draft: {
        documentType: "invoice",
        rawInput: "factuur",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 1, unitPriceExcl: 10, vatRate: 21 }]
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });

    const res = await flow.handleIncoming({ from: "316123", text: "factuur maken" });
    expect(res.state).toBe("collect_details");
    expect(res.message.toLowerCase()).toContain("vereist");
    expect(res.message.toLowerCase()).toContain("voorbeeld");
  });

  it("runs quote draft then confirm", async () => {
    const sender = new FakeSender();
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: true,
      mode: "quote" as const,
      draft: {
        documentType: "quote",
        rawInput: "offerte test",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 2, unitPriceExcl: 50, vatRate: 21 }],
        date: "2025-01-01"
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });

    const start = await flow.handleIncoming({
      from: "316123",
      text: "offerte voor klus 2 uur x 50 ex btw 21%"
    });
    expect(start.state).toBe("draft_preview");
    expect(sender.sent.length).toBe(1);
    expect(flow.getPending("316123")).toBeDefined();

    const confirm = await flow.handleIncoming({ from: "316123", text: "bevestigen" });
    expect(confirm.state).toBe("confirmed");
    expect(flow.getPending("316123")).toBeUndefined();
    expect(sender.sent.length).toBe(2);
    expect(sender.sent[1].body.toLowerCase()).toContain("wil je nu");
  });

  it("includes PDF link in confirmation (relative)", async () => {
    const sender = new FakeSender();
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: true,
      mode: "quote" as const,
      draft: {
        documentType: "quote",
        rawInput: "offerte test",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 2, unitPriceExcl: 50, vatRate: 21 }],
        date: "2025-01-01"
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });

    await flow.handleIncoming({ from: "316123", text: "offerte klus 2 uur x 50 ex btw 21%" });
    const confirm = await flow.handleIncoming({ from: "316123", text: "bevestigen" });
    expect(confirm.message).toContain("/wa/pdf/");
  });

  it("shows missing fields and confidence in preview", async () => {
    const sender = new FakeSender();
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: true,
      mode: "quote" as const,
      draft: {
        documentType: "quote",
        rawInput: "offerte test",
        missingFields: ["kvk"],
        confidence: "low" as const,
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 2, unitPriceExcl: 50, vatRate: 21 }]
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });

    const res = await flow.handleIncoming({ from: "316123", text: "offerte klus 2 uur x 50 ex btw 21%" });
    expect(res.ok).toBe(true);
    expect(res.message.toLowerCase()).toContain("ontbrekend");
    expect(res.message.toLowerCase()).toContain("vertrouwen");
    expect(sender.sent[0]?.body.toLowerCase()).toContain("vertrouwen");
  });

  it("returns error when WhatsApp sending fails", async () => {
    const sender = new FailingSender();
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: true,
      mode: "quote" as const,
      draft: {
        documentType: "quote",
        rawInput: "offerte test",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 2, unitPriceExcl: 50, vatRate: 21 }]
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });

    const res = await flow.handleIncoming({ from: "316123", text: "offerte klus 2 uur x 50 ex btw 21%" });
    expect(res.ok).toBe(false);
    expect(res.errorCode).toBe("whatsapp_send_error");
  });

  it("uses UF_PUBLIC_BASE_URL when set", async () => {
    process.env.UF_PUBLIC_BASE_URL = "https://example.test";
    const sender = new FakeSender();
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: true,
      mode: "quote" as const,
      draft: {
        documentType: "quote",
        rawInput: "offerte test",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 2, unitPriceExcl: 50, vatRate: 21 }]
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });

    await flow.handleIncoming({ from: "316123", text: "offerte klus 2 uur x 50 ex btw 21%" });
    const confirm = await flow.handleIncoming({ from: "316123", text: "bevestigen" });
    expect(confirm.message).toContain("https://example.test");
  });

  it("handles missing settings", async () => {
    const sender = new FakeSender();
    const store = createStore(false);
    const draftService = new FakeDraftService(() => ({
      ok: true,
      mode: "quote" as const,
      draft: {
        documentType: "quote",
        rawInput: "offerte test",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 2, unitPriceExcl: 50, vatRate: 21 }]
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });

    const res = await flow.handleIncoming({ from: "316123", text: "offerte klus" });
    expect(res.state).toBe("idle");
    expect(flow.getPending("316123")).toBeUndefined();
    expect(sender.sent[0]?.body).toMatch(/bedrijfsgegevens/i);
  });

  it("cancels pending draft", async () => {
    const sender = new FakeSender();
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: true,
      mode: "quote" as const,
      draft: {
        documentType: "quote",
        rawInput: "offerte test",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 2, unitPriceExcl: 50, vatRate: 21 }]
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });

    await flow.handleIncoming({ from: "316123", text: "offerte klus 2 uur x 50 ex btw 21%" });
    const cancel = await flow.handleIncoming({ from: "316123", text: "annuleer" });
    expect(cancel.state).toBe("cancelled");
    expect(flow.getPending("316123")).toBeUndefined();
  });

  it("returns friendly error on draft failure", async () => {
    const sender = new FakeSender();
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: false as const,
      mode: "quote" as const,
      type: "llm_error" as const,
      message: "down"
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });

    const res = await flow.handleIncoming({ from: "316123", text: "offerte klus 2 uur x 50 ex btw 21%" });
    expect(res.ok).toBe(false);
    expect(res.state).toBe("error");
    expect(flow.getPending("316123")).toBeUndefined();
    expect(
      res.message.toLowerCase().includes("kon je gegevens niet goed lezen") ||
        res.message.toLowerCase().includes("er ging iets mis")
    ).toBe(true);
  });

  it("returns timeout-specific message on LLM timeout", async () => {
    const sender = new FakeSender();
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: false as const,
      mode: "quote" as const,
      type: "llm_error" as const,
      message: "LLM call failed",
      issues: "OpenAI request timed out after 15000ms"
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });

    const res = await flow.handleIncoming({ from: "316123", text: "offerte klus 2 uur x 50 ex btw 21%" });
    expect(res.ok).toBe(false);
    expect(res.state).toBe("error");
    expect(res.message.toLowerCase()).toContain("timeout");
  });

  it("handles long multi-line quote request gracefully", async () => {
    const sender = new FakeSender();
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: true,
      mode: "quote" as const,
      draft: {
        documentType: "quote",
        rawInput: "multiline",
        missingFields: [],
        customerName: "Jansen BV",
        items: [
          { description: "Ontwerp en wireframes", quantity: 8, unitPriceExcl: 85, vatRate: 21 },
          { description: "Bouwen website", quantity: 20, unitPriceExcl: 85, vatRate: 21 }
        ],
        date: "2025-01-01"
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });

    const text = `ik wil graag een offerte met deze gegevens.

Klant: Jansen BV
Items:
Ontwerp en wireframes – 8 uur × €85,00 – 21% btw
Bouwen website in CMS – 20 uur × €85,00 – 21% btw`;

    const res = await flow.handleIncoming({ from: "316123", text });
    expect(res.state).toBe("draft_preview");
    expect(res.message.toLowerCase()).toContain("concept offerte");
  });

  it("detects quote intent from natural message", async () => {
    const sender = new FakeSender();
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: true,
      mode: "quote" as const,
      draft: {
        documentType: "quote",
        rawInput: "ik moet een offerte",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Schilderen woonkamer", quantity: 8, unitPriceExcl: 50, vatRate: 21 }]
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });
    const res = await flow.handleIncoming({
      from: "316123",
      text: "ik moet een offerte voor schilderen woonkamer 30m2 btw 21%"
    });
    expect(res.state).toBe("draft_preview");
    expect(res.message.toLowerCase()).toContain("concept offerte");
  });

  it("detects invoice intent from natural message", async () => {
    const sender = new FakeSender();
    const store = createStore(true);
    const draftService = new FakeDraftService((mode) => ({
      ok: true,
      mode,
      draft: {
        documentType: "invoice",
        rawInput: "factuur",
        missingFields: [],
        customerName: "Jansen BV",
        items: [{ description: "Werk", quantity: 1, unitPriceExcl: 100, vatRate: 21 }]
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });
    const res = await flow.handleIncoming({ from: "316123", text: "kun je een factuur maken voor Jansen BV?" });
    expect(res.state).toBe("draft_preview");
    expect(res.message.toLowerCase()).toContain("concept factuur");
  });

  it("asks clarification when both quote and invoice words appear", async () => {
    const sender = new FakeSender();
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: true,
      mode: "quote" as const,
      draft: {
        documentType: "quote",
        rawInput: "offerte",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 1, unitPriceExcl: 100, vatRate: 21 }]
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });
    const res = await flow.handleIncoming({ from: "316123", text: "ik heb een offerte en factuur nodig" });
    expect(res.state).toBe("select_document_type");
    expect(res.message.toLowerCase()).toContain("bedoel je een offerte of een factuur");
  });

  it("after finishing a quote, offers next actions", async () => {
    const sender = new FakeSender();
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: true,
      mode: "quote" as const,
      draft: {
        documentType: "quote",
        rawInput: "offerte test",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 2, unitPriceExcl: 50, vatRate: 21 }]
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });

    await flow.handleIncoming({ from: "316123", text: "offerte klus 2 uur x 50 ex btw 21%" });
    const confirm = await flow.handleIncoming({ from: "316123", text: "bevestigen" });
    expect(confirm.state).toBe("confirmed");
    expect(sender.sent[sender.sent.length - 1].body.toLowerCase()).toContain("wil je nu");
    expect(sender.sent[sender.sent.length - 1].body.toLowerCase()).toContain("offerte");
    expect(sender.sent[sender.sent.length - 1].body.toLowerCase()).toContain("factuur");
  });

  it("unknown input gets friendly fallback", async () => {
    const sender = new FakeSender();
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: true,
      mode: "quote" as const,
      draft: {
        documentType: "quote",
        rawInput: "offerte test",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 2, unitPriceExcl: 50, vatRate: 21 }]
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });

    const res = await flow.handleIncoming({ from: "316123", text: "regel dit even voor mij" });
    expect(res.state).toBe("select_document_type");
    expect(res.message.toLowerCase()).toContain("offerte of factuur");
  });

  it("works without sender configured", async () => {
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: true,
      mode: "quote" as const,
      draft: {
        documentType: "quote",
        rawInput: "offerte test",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 2, unitPriceExcl: 50, vatRate: 21 }]
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender: null });

    const res = await flow.handleIncoming({ from: "316123", text: "offerte klus 2 uur x 50 ex btw 21%" });
    expect(res.ok).toBe(true);
    expect(res.state).toBe("draft_preview");
  });

  it("ignores duplicate message ids", async () => {
    const sender = new FakeSender();
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: true,
      mode: "quote" as const,
      draft: {
        documentType: "quote",
        rawInput: "dup",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 1, unitPriceExcl: 50, vatRate: 21 }]
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });
    await flow.handleIncoming({ from: "316123", text: "offerte klus", messageId: "mid-1" });
    const before = sender.sent.length;
    const res = await flow.handleIncoming({ from: "316123", text: "offerte klus", messageId: "mid-1" });
    expect(sender.sent.length).toBe(before);
    expect(res.errorCode).toBe("duplicate");
  });

  it("resets on explicit reset command", async () => {
    const sender = new FakeSender();
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: true,
      mode: "quote" as const,
      draft: {
        documentType: "quote",
        rawInput: "offerte test",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 1, unitPriceExcl: 10, vatRate: 21 }]
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });
    await flow.handleIncoming({ from: "316123", text: "offerte klus 2 uur x 50 ex btw 21%" });
    const res = await flow.handleIncoming({ from: "316123", text: "reset" });
    expect(res.state).toBe("select_document_type");
    expect(flow.getPending("316123")).toBeUndefined();
  });

  it("resets after long inactivity based on timestamp", async () => {
    const sender = new FakeSender();
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: true,
      mode: "quote" as const,
      draft: {
        documentType: "quote",
        rawInput: "offerte test",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 1, unitPriceExcl: 10, vatRate: 21 }]
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });
    await flow.handleIncoming({ from: "316123", text: "offerte klus", timestamp: "0" });
    const res = await flow.handleIncoming({ from: "316123", text: "hoi", timestamp: "4000" }); // > 45 min
    expect(res.state).toBe("select_document_type");
    expect(flow.getPending("316123")).toBeUndefined();
  });

  it("handles multi-turn missing fields to preview", async () => {
    const sender = new FakeSender();
    const store = createStore(true);
    const draftService = new FakeDraftService((_mode, text) => {
      if (text.includes("Items:")) {
        return {
          ok: true,
          mode: "quote" as const,
          draft: {
            documentType: "quote",
            rawInput: text,
            missingFields: [],
            customerName: "Klant BV",
            items: [{ description: "Werk", quantity: 1, unitPriceExcl: 50, vatRate: 21 }]
          }
        };
      }
      return {
        ok: true,
        mode: "quote" as const,
        draft: {
          documentType: "quote",
          rawInput: text,
          missingFields: ["items"],
          customerName: "Klant BV",
          items: []
        }
      };
    });
    const flow = createWhatsAppFlow({ draftService, store, sender });
    const first = await flow.handleIncoming({ from: "316123", text: "offerte voor Klant BV" });
    expect(first.state).toBe("collect_details");
    const second = await flow.handleIncoming({
      from: "316123",
      text: "Items: Werk 1 x 50 ex btw 21%"
    });
    expect(second.state).toBe("draft_preview");
  });

  it("surfaces token error with friendly message", async () => {
    const sender = new (class extends FakeSender {
      async sendText() {
        this.sent.push({ to: "316123", body: "fail" });
        return { success: false, errorCode: "190", httpStatus: 401, tokenError: true };
      }
    })();
    const store = createStore(true);
    const draftService = new FakeDraftService(() => ({
      ok: true,
      mode: "quote" as const,
      draft: {
        documentType: "quote",
        rawInput: "offerte test",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 1, unitPriceExcl: 10, vatRate: 21 }]
      }
    }));
    const flow = createWhatsAppFlow({ draftService, store, sender });
    const res = await flow.handleIncoming({ from: "316123", text: "offerte klus 2 uur x 50 ex btw 21%" });
    expect(res.ok).toBe(false);
    expect(res.message.toLowerCase()).toContain("whatsapp");
  });
});
