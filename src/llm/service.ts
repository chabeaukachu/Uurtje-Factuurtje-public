import { buildSystemPrompt, buildUserPrompt, type DraftMode } from "./prompts";
import { parseDraftInvoice, parseDraftQuote } from "./schema";
import type { LLMClient } from "./client";
import type { DraftResult } from "./result";

function sanitizeSupplierLeak(raw: string): string {
  // Placeholder hook for future sanitization (e.g., strip supplier identifiers if ever present).
  return raw;
}

export class DraftService {
  constructor(private readonly llm: LLMClient, private readonly modelHint?: string) {}

  async createDraft(mode: DraftMode, rawText: string): Promise<DraftResult> {
    const system = buildSystemPrompt();
    const user = buildUserPrompt(mode, rawText);

    let rawOutput: string;
    try {
      rawOutput = await this.llm.call({ system, user, modelHint: this.modelHint });
    } catch (err) {
      return {
        ok: false,
        mode,
        type: "llm_error",
        message: "LLM call failed",
        issues: err instanceof Error ? err.message : err
      };
    }

    const cleanedOutput = sanitizeSupplierLeak(rawOutput);

    let json: unknown;
    try {
      json = JSON.parse(cleanedOutput);
    } catch (err) {
      return {
        ok: false,
        mode,
        type: "json_error",
        message: "LLM output was not valid JSON",
        rawOutput: cleanedOutput,
        issues: err instanceof Error ? err.message : err
      };
    }

    try {
      if (mode === "quote") {
        const draft = parseDraftQuote(json);
        return { ok: true, mode, draft };
      } else {
        const draft = parseDraftInvoice(json);
        return { ok: true, mode, draft };
      }
    } catch (err) {
      return {
        ok: false,
        mode,
        type: "validation_error",
        message: "LLM output did not match draft schema",
        rawOutput: cleanedOutput,
        issues: err instanceof Error ? err.message : err
      };
    }
  }
}
