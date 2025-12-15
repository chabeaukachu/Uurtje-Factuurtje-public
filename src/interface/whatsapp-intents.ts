export type DetectedIntent = "quote" | "invoice" | "help" | "ambiguous" | "unknown";

const QUOTE_KEYWORDS = ["offerte", "prijsopgave", "offerte maken", "offerte voor"];
const INVOICE_KEYWORDS = ["factuur", "rekening", "nota", "factuurtje"];
const HELP_KEYWORDS = ["hoi", "hey", "hallo", "help", "menu", "wat kun je", "wat doe je"];

function matchesAny(text: string, keywords: string[]): boolean {
  return keywords.some((k) => text.includes(k));
}

export function detectIntentFromText(message: string): DetectedIntent {
  const normalized = message.trim().toLowerCase().replace(/\s+/g, " ");
  const isHelp = matchesAny(normalized, HELP_KEYWORDS);
  const isQuote = matchesAny(normalized, QUOTE_KEYWORDS);
  const isInvoice = matchesAny(normalized, INVOICE_KEYWORDS);

  if (isQuote && isInvoice) return "ambiguous";
  if (isQuote) return "quote";
  if (isInvoice) return "invoice";
  if (isHelp) return "help";
  return "unknown";
}
