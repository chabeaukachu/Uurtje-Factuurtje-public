import type { DraftInvoiceFromLLM, DraftQuoteFromLLM } from "./schema";
import type { DraftMode } from "./prompts";

export type DraftSuccess =
  | { ok: true; mode: "quote"; draft: DraftQuoteFromLLM }
  | { ok: true; mode: "invoice"; draft: DraftInvoiceFromLLM };

export type DraftErrorType = "llm_error" | "json_error" | "validation_error";

export interface DraftError {
  ok: false;
  mode: DraftMode;
  type: DraftErrorType;
  message: string;
  rawOutput?: string;
  issues?: unknown;
}

export type DraftResult = DraftSuccess | DraftError;
