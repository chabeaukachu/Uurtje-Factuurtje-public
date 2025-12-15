import type { Request, Response } from "express";

export type WhatsAppTextMessage = {
  from: string;
  text: string;
  timestamp?: string;
  messageId?: string;
};

export type WhatsAppIntent = "settings" | "quote" | "invoice" | "unknown";

export type WhatsAppReply = {
  to: string;
  text: string;
};

// Stub-only intent parsing; see docs/UX_FLOW.md for conceptual flows.
export function parseIntent(text: string): WhatsAppIntent {
  const lower = text.toLowerCase();
  if (lower.trim() === "instellingen") return "settings";
  if (lower.includes("offerte")) return "quote";
  if (lower.includes("factuur")) return "invoice";
  return "unknown";
}

export function determineNextStep(message: WhatsAppTextMessage): { intent: WhatsAppIntent; reply: WhatsAppReply } {
  const intent = parseIntent(message.text);
  const baseReply = (() => {
    switch (intent) {
      case "settings":
        return (
          "Stuur je bedrijfsgegevens (KVK, BTW-id, IBAN, adres, e-mail) via de app/CLI/API. " +
          "Daarna kun je offertes of facturen laten genereren. Preview + bevestiging blijft verplicht."
        );
      case "quote":
        return (
          "Nieuwe offerte: stuur een korte omschrijving (klant, werk, uren x tarief, btw %). " +
          "We maken een concept, tonen een preview, en vragen bevestiging voordat de PDF wordt gemaakt."
        );
      case "invoice":
        return (
          "Nieuwe factuur: stuur klant, werk, uren x tarief, btw %. " +
          "We maken een concept (of op basis van een offerte), tonen een preview, en vragen bevestiging voordat de PDF wordt gemaakt."
        );
      default:
        return "Ik herken het niet. Stuur ‘instellingen’, of een bericht met ‘offerte’ of ‘factuur’ om te beginnen.";
    }
  })();

  return {
    intent,
    reply: {
      to: message.from,
      text: baseReply
    }
  };
}

/**
 * Stub Express handler for future webhook wiring.
 * Not registered in the app yet; for documentation only.
 */
export function createWhatsAppStubHandler() {
  return (_req: Request, res: Response) => {
    return res.status(200).json({
      ok: true,
      note: "WhatsApp stub only, no live integration in Phase 1. Wire this when ready."
    });
  };
}
