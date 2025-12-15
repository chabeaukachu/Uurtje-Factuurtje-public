import { describe, it, expect } from "vitest";
import { DraftService } from "../../src/llm/service";
import type { LLMClient } from "../../src/llm/client";
import type { DraftMode } from "../../src/llm/prompts";

class FakeLLM implements LLMClient {
  constructor(private readonly responder: (mode: DraftMode, text: string) => string) {}

  async call(args: { system: string; user: string }): Promise<string> {
    const mode: DraftMode = args.user.includes("offerte") ? "quote" : "invoice";
    return this.responder(mode, args.user);
  }
}

describe("DraftService", () => {
  it("returns a quote draft on happy path", async () => {
    const llm = new FakeLLM((_mode, _text) =>
      JSON.stringify({
        documentType: "quote",
        rawInput: "Maak een offerte voor schilderwerk.",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 2, unitPriceExcl: 50, vatRate: 21 }]
      })
    );
    const service = new DraftService(llm);
    const result = await service.createDraft("quote", "Maak een offerte voor schilderwerk.");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.mode).toBe("quote");
      expect(result.draft.items).toHaveLength(1);
    }
  });

  it("returns an invoice draft on happy path", async () => {
    const llm = new FakeLLM((_mode, _text) =>
      JSON.stringify({
        documentType: "invoice",
        rawInput: "Factuur voor schilderwerk.",
        missingFields: [],
        customerName: "Klant BV",
        items: [{ description: "Werk", quantity: 1, unitPriceExcl: 100, vatRate: 21 }]
      })
    );
    const service = new DraftService(llm);
    const result = await service.createDraft("invoice", "Factuur voor schilderwerk.");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.mode).toBe("invoice");
      expect(result.draft.items[0].vatRate).toBe(21);
    }
  });

  it("handles invalid JSON output", async () => {
    const llm = new FakeLLM(() => "not json");
    const service = new DraftService(llm);
    const result = await service.createDraft("quote", "Maak een offerte.");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.type).toBe("json_error");
      expect(result.rawOutput).toBe("not json");
    }
  });

  it("handles validation errors", async () => {
    const llm = new FakeLLM(() =>
      JSON.stringify({
        documentType: "quote",
        rawInput: "Test",
        missingFields: [],
        // customerName missing
        items: []
      })
    );
    const service = new DraftService(llm);
    const result = await service.createDraft("quote", "Test");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.type).toBe("validation_error");
      expect(result.rawOutput).toBeDefined();
    }
  });

  it("handles llm errors", async () => {
    const llm: LLMClient = {
      async call() {
        throw new Error("LLM down");
      }
    };
    const service = new DraftService(llm);
    const result = await service.createDraft("invoice", "Factuur a.u.b.");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.type).toBe("llm_error");
      expect(result.message).toContain("LLM call failed");
    }
  });
});
