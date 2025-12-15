import type {
  DraftBase,
  DraftInvoiceFromLLM,
  DraftLineItem,
  DraftQuoteFromLLM
} from "./schema";

export type DraftConfidence = "low" | "medium" | "high";

export type { DraftBase, DraftLineItem, DraftQuoteFromLLM, DraftInvoiceFromLLM };
