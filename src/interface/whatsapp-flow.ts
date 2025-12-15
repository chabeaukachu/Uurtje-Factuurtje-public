import { computeTotals } from "../domain/calculations";
import type { Quote, Invoice, LineItem, CompanySettings } from "../domain/models";
import type { DraftService } from "../llm/service";
import type { DraftInvoiceFromLLM, DraftQuoteFromLLM } from "../llm/schema";
import type { AppStore } from "../storage";
import { generateQuotePdf } from "../pdf/quote";
import { generateInvoicePdf } from "../pdf/invoice";
import { logger } from "../server/logger";
import { metrics } from "../server/metrics";
import { parseIntent, type WhatsAppIntent, type WhatsAppTextMessage } from "./whatsapp";
import type { WhatsAppSender } from "./whatsapp-sender";
import { detectIntentFromText, type DetectedIntent } from "./whatsapp-intents";

// UX philosophy: be forgiving on input, always offer a next step, and keep state transitions explicit/testable.

type PendingDraft =
  | { type: "quote"; draft: DraftQuoteFromLLM; rawText: string }
  | { type: "invoice"; draft: DraftInvoiceFromLLM; rawText: string };

type FlowState =
  | "idle"
  | "select_document_type"
  | "collect_details"
  | "draft_preview"
  | "confirm_or_edit"
  | "done"
  | "cancelled"
  | "confirmed"
  | "error";

type DocumentType = "quote" | "invoice";

interface ConversationContext {
  state: FlowState;
  docType?: DocumentType;
  pendingType?: DocumentType;
  draft?: DraftQuoteFromLLM | DraftInvoiceFromLLM;
  accumulatedText?: string;
  lastMessageAt?: number;
}

export interface WhatsAppFlowDeps {
  draftService: DraftService;
  store: AppStore;
  sender?: WhatsAppSender | null;
}

export interface FlowResult {
  ok: boolean;
  intent: WhatsAppIntent | "confirm" | "cancel" | "unknown";
  state: FlowState;
  message: string;
  pendingType?: "quote" | "invoice";
  error?: string;
  errorCode?: string;
}

const CONFIRM_KEYWORDS = ["bevestig", "bevestigen", "ok", "oke", "oké", "ja"];
const CANCEL_KEYWORDS = ["annuleer", "annuleren", "cancel", "stop", "nee"];
const STOP_KEYWORDS = ["stop", "klaar", "nee", "annuleer"];
const RESET_KEYWORDS = ["reset", "opnieuw", "nieuw gesprek", "begin opnieuw"];
const RESET_THRESHOLD_MS = 45 * 60 * 1000;

// WhatsApp flow states (mini state diagram):
// idle -> (quote/invoice intent) -> pending_quote/pending_invoice -> confirm -> confirmed -> idle
// idle -> help/unknown -> idle (with menu/help reply)
// pending_* -> cancel -> cancelled -> idle
// pending_* -> confirm -> confirmed (PDF created + post-options) -> idle
// Errors send friendly message and return to idle.

function isConfirm(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  return CONFIRM_KEYWORDS.includes(normalized);
}

function isCancel(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  return CANCEL_KEYWORDS.includes(normalized);
}

function formatMoney(amount: number): string {
  return `€${amount.toFixed(2)}`;
}

function mapItems(items: Array<DraftQuoteFromLLM["items"][number]>): LineItem[] {
  return items.map((item) => ({
    description: item.description,
    quantity: item.quantity,
    unitPriceExcl: item.unitPriceExcl,
    vatRate: item.vatRate,
    serviceDate: item.serviceDate,
    servicePeriod: item.servicePeriod
  }));
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function renderMainHelpMessage(): string {
  return [
    "Hey 👋 ik ben je offerte-/factuur-assistent.",
    "Ik kan:",
    "– een offerte maken (bijv. 'offerte schilderen woonkamer 30m2 btw 21%')",
    "– een factuur maken (bijv. 'factuur voor Jansen BV, schilderwerk 8u à 60 ex btw 21%')",
    "– je laatste document opnieuw sturen",
    "Waar heb je nu hulp bij: offerte of factuur?"
  ].join("\n");
}

function renderUnknownFriendly(): string {
  return [
    "Ik weet nog niet zeker of je een offerte of factuur bedoelt.",
    "Wil je:",
    "– een offerte laten maken",
    "– een factuur laten maken",
    "Typ 'offerte' of 'factuur' en voeg gerust details toe (bijv. 'offerte schilderen woonkamer 30m2')."
  ].join("\n");
}

function renderClarification(): string {
  return [
    "Bedoel je een offerte of een factuur?",
    "Antwoord met 'offerte' of 'factuur' en voeg details toe."
  ].join("\n");
}

function renderPreviewMessage(draft: DraftQuoteFromLLM | DraftInvoiceFromLLM): string {
  const items = mapItems(draft.items);
  const totals = computeTotals(items);
  const lines: string[] = [
    draft.documentType === "quote"
      ? `Concept offerte voor ${draft.customerName}.`
      : `Concept factuur voor ${draft.customerName}.`,
    `Items: ${items.length}, totaal incl: ${formatMoney(totals.totalIncl)}.`
  ];
  if (draft.missingFields?.length) {
    lines.push(`Ontbrekend: ${draft.missingFields.join(", ")}.`);
  }
  if (draft.confidence) {
    lines.push(`Vertrouwen: ${draft.confidence}.`);
  }
  lines.push(
    "Klopt dit? Antwoord met:",
    "– 'bevestigen' om de PDF te maken",
    "– 'aanpassen' of stuur extra info om te wijzigen",
    "– 'annuleer' om te stoppen"
  );
  return lines.join("\n");
}

function buildSettingsMissingMessage(): string {
  return [
    "Ik heb je bedrijfsgegevens nog niet. Configureer eerst je instellingen via API/CLI en probeer daarna opnieuw.",
    "Wil je een voorbeeldbestand? Typ 'help'."
  ].join("\n");
}

function renderPostQuoteOptions(total: number, link: string): string {
  return [
    `✅ Offerte aangemaakt. Totaal incl: ${formatMoney(total)}. PDF: ${link}`,
    "Wil je nu:",
    "– een nieuwe offerte",
    "– een nieuwe factuur",
    "– of stoppen?",
    "Antwoord met 'offerte', 'factuur' of 'stop'."
  ].join("\n");
}

function renderPostInvoiceOptions(total: number, link: string): string {
  return [
    `✅ Factuur aangemaakt. Totaal incl: ${formatMoney(total)}. PDF: ${link}`,
    "Wil je nu:",
    "– een nieuwe offerte",
    "– een nieuwe factuur",
    "– of stoppen?",
    "Antwoord met 'offerte', 'factuur' of 'stop'."
  ].join("\n");
}

function renderSettingsReply(): string {
  return [
    "Stuur je bedrijfsgegevens via API/CLI (KVK, BTW-id, IBAN, adres, e-mail).",
    "Daarna kun je offertes/facturen genereren.",
    "Waarmee wil je beginnen: offerte of factuur?"
  ].join("\n");
}

function renderQuoteTemplateHelp(): string {
  return [
    "Ik kan een offerte voor je maken. Stuur in één bericht minimaal:",
    "Vereist:",
    "– Klantnaam",
    "– Omschrijving",
    "– Items met aantal x prijs ex btw + btw% (bijv. '8 uur x 85 ex btw 21%')",
    "Optioneel:",
    "– Adres, e-mail",
    "– Geldig tot / referentie",
    "",
    "Voorbeeld:",
    "offerte voor Jansen BV, website",
    "Items:",
    "Ontwerp – 8 uur x 85 ex btw 21%",
    "Bouwen – 20 uur x 85 ex btw 21%"
  ].join("\n");
}

function renderInvoiceTemplateHelp(): string {
  return [
    "Ik kan een factuur voor je maken. Stuur in één bericht minimaal:",
    "Vereist:",
    "– Klantnaam",
    "– Omschrijving",
    "– Items met aantal x prijs ex btw + btw% (bijv. '8 uur x 85 ex btw 21%')",
    "Optioneel:",
    "– Adres, e-mail",
    "– Factuurdatum / vervaldatum / referentie",
    "",
    "Voorbeeld:",
    "factuur voor Jansen BV, schilderwerk",
    "Items:",
    "Schilderen – 8 uur x 60 ex btw 21%",
    "Materiaal – 1 x 100 ex btw 21%"
  ].join("\n");
}

function renderGreeting(docTypeHint?: DocumentType): string {
  const lines = [
    "Hey 👋 ik ben je offerte-/factuur-assistent.",
    "Wil je een offerte of factuur maken?"
  ];
  if (docTypeHint === "quote") {
    lines.push("Ik maak een offerte. Stuur klantnaam + items (aantal x prijs ex btw + btw%).");
  } else if (docTypeHint === "invoice") {
    lines.push("Ik maak een factuur. Stuur klantnaam + items (aantal x prijs ex btw + btw%).");
  } else {
    lines.push("Voorbeeld: 'offerte schilderwerk woonkamer 8 uur x 60 ex btw 21%'.");
  }
  return lines.join("\n");
}

function renderMissingFieldsPrompt(draft: DraftQuoteFromLLM | DraftInvoiceFromLLM, missing: string[]): string {
  const items = mapItems(draft.items ?? []);
  const summary: string[] = [];
  summary.push(
    draft.documentType === "quote"
      ? `Ik heb een concept offerte voor ${draft.customerName || "onbekende klant"}.`
      : `Ik heb een concept factuur voor ${draft.customerName || "onbekende klant"}.`
  );
  summary.push(`Items: ${items.length}`);
  if (missing.length) {
    summary.push(`Nog nodig: ${missing.join(", ")}.`);
  }
   if (draft.confidence) {
     summary.push(`Vertrouwen: ${draft.confidence}.`);
   }
  summary.push("Stuur de ontbrekende info, of meer details, dan werk ik het concept bij.");
  return summary.join("\n");
}

function renderPostDoneMenu(): string {
  return [
    "Wat wil je nu doen?",
    "– nieuwe offerte",
    "– nieuwe factuur",
    "– stoppen",
    "Antwoord met 'offerte', 'factuur' of 'stop'."
  ].join("\n");
}

function renderSenderConfigError(): string {
  return [
    "Ik kan nu even geen berichten versturen via WhatsApp door een configuratieprobleem.",
    "Probeer het later opnieuw of controleer de WhatsApp-instellingen."
  ].join("\n");
}

function hasDetails(text: string): boolean {
  const normalized = text.toLowerCase();
  const hasNumbers = /\d/.test(normalized);
  const hasItemsMarker = normalized.includes("item") || normalized.includes(" x ") || normalized.includes("×") || normalized.includes("€");
  const hasColonSections = normalized.includes("klant:") || normalized.includes("items:") || normalized.includes("adres:");
  const wordCount = normalized.split(/\s+/).filter(Boolean).length;
  return hasNumbers || hasItemsMarker || hasColonSections || wordCount >= 5;
}

function appendCompact(accumulated: string | undefined, addition: string): string {
  const joined = (accumulated ? `${accumulated}\n` : "") + addition.trim();
  // Keep last 4000 chars to avoid unbounded growth.
  return joined.slice(-4000);
}

function parseTimestampMs(timestamp?: string): number | undefined {
  if (!timestamp) return undefined;
  const num = Number(timestamp);
  if (!Number.isFinite(num)) return undefined;
  // WhatsApp timestamp is seconds; convert to ms if it looks like seconds.
  return num > 1e12 ? num : num * 1000;
}

function isResetCommand(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  return RESET_KEYWORDS.includes(normalized);
}

function nowMs(): number {
  return Date.now();
}

function addProcessedId(
  cache: Map<string, { ids: Set<string>; order: string[] }>,
  sender: string,
  id: string,
  maxPerSender = 30
): void {
  const existing = cache.get(sender) ?? { ids: new Set<string>(), order: [] };
  if (!existing.ids.has(id)) {
    existing.ids.add(id);
    existing.order.push(id);
    if (existing.order.length > maxPerSender) {
      const toRemove = existing.order.shift();
      if (toRemove) existing.ids.delete(toRemove);
    }
    cache.set(sender, existing);
  }
}

function hasProcessedId(cache: Map<string, { ids: Set<string>; order: string[] }>, sender: string, id: string): boolean {
  const existing = cache.get(sender);
  if (!existing) return false;
  return existing.ids.has(id);
}

function isTimeoutIssue(issues: unknown): boolean {
  if (!issues) return false;
  const text = typeof issues === "string" ? issues : JSON.stringify(issues);
  const lower = text.toLowerCase();
  return lower.includes("timeout") || lower.includes("timed out");
}

function getMissingRequired(draft: DraftQuoteFromLLM | DraftInvoiceFromLLM): string[] {
  const missing: string[] = [];
  const fromDraft = draft.missingFields ?? [];
  missing.push(...fromDraft);
  if (!draft.customerName || draft.customerName.trim().length === 0) {
    missing.push("klantnaam");
  }
  if (!draft.items || draft.items.length === 0) {
    missing.push("items");
  }
  const hasIncompleteItem = (draft.items ?? []).some(
    (i) => typeof i.quantity !== "number" || typeof i.unitPriceExcl !== "number"
  );
  if (hasIncompleteItem) {
    missing.push("items");
  }
  return Array.from(new Set(missing));
}

function applySimpleRefinement(
  draft: DraftQuoteFromLLM | DraftInvoiceFromLLM | undefined,
  text: string
): { changed: boolean; draft?: DraftQuoteFromLLM | DraftInvoiceFromLLM } {
  if (!draft) return { changed: false };
  const lower = text.toLowerCase();
  let changed = false;
  const updated = { ...draft };

  const emailMatch = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  if (emailMatch && !updated.customerEmail) {
    updated.customerEmail = emailMatch[0];
    changed = true;
  }

  const dateMatch = text.match(/\b(\d{1,2}[-/]\d{1,2}[-/]\d{2,4})\b/);
  if (dateMatch) {
    const dateVal = dateMatch[1];
    if (lower.includes("factuurdatum") && (updated as DraftInvoiceFromLLM).invoiceDate === undefined) {
      (updated as DraftInvoiceFromLLM).invoiceDate = dateVal;
      changed = true;
    } else if (lower.includes("verval") || lower.includes("due")) {
      (updated as DraftInvoiceFromLLM).dueDate = (updated as DraftInvoiceFromLLM).dueDate ?? dateVal;
      changed = true;
    } else if (lower.includes("geldig") && updated.documentType === "quote" && updated.expiryDate === undefined) {
      (updated as DraftQuoteFromLLM).expiryDate = dateVal;
      changed = true;
    }
  }

  if (lower.includes("adres") && !updated.customerAddress?.street) {
    const after = text.split(/adres[^:]*:/i)[1] ?? text.split(/adres is/i)[1];
    const street = (after ?? text).trim();
    if (street.length > 0) {
      updated.customerAddress = { ...(updated.customerAddress ?? {}), street };
      changed = true;
    }
  }

  return { changed, draft: updated };
}

export class WhatsAppFlow {
  private readonly pending = new Map<string, PendingDraft>();
  private readonly pdfs = new Map<
    string,
    { buffer: Buffer; filename: string; contentType: string; kind: "quote" | "invoice" }
  >();
  private readonly contexts = new Map<string, ConversationContext>();
  private readonly processedIds = new Map<string, { ids: Set<string>; order: string[] }>();
  private lastTokenIssue = false;

  constructor(private readonly deps: WhatsAppFlowDeps) {}

  private getContext(sender: string): ConversationContext {
    return this.contexts.get(sender) ?? { state: "idle" };
  }

  private setContext(sender: string, ctx: ConversationContext): void {
    this.contexts.set(sender, ctx);
  }

  private resetContext(sender: string): void {
    this.contexts.delete(sender);
    this.pending.delete(sender);
  }

  getPending(sender: string): PendingDraft | undefined {
    return this.pending.get(sender);
  }

  getPdf(id: string):
    | { buffer: Buffer; filename: string; contentType: string; kind: "quote" | "invoice" }
    | undefined {
    return this.pdfs.get(id);
  }

  private async sendText(to: string, body: string): Promise<boolean> {
    this.lastTokenIssue = false;
    if (!this.deps.sender) {
      logger.info({ source: "whatsapp-flow", to, note: "sender_not_configured", body });
      return true;
    }
    const result = await this.deps.sender.sendText({ to, body });
    if (!result.success) {
      const tokenIssue =
        result.tokenError ||
        result.errorCode === "190" ||
        result.httpStatus === 401 ||
        (result.errorMessage && result.errorMessage.toLowerCase().includes("access token"));
      this.lastTokenIssue = tokenIssue;
      logger.error({
        source: "whatsapp-flow",
        to,
        error: result.errorMessage,
        errorCode: result.errorCode,
        status: result.httpStatus
      });
      metrics.recordWhatsAppFlow({ state: "error" });
      if (tokenIssue) {
        await this.deps.sender
          ?.sendText({ to, body: renderSenderConfigError() })
          .catch(() => undefined);
      }
      return false;
    }
    return true;
  }

  private ensureSettings(): CompanySettings | undefined {
    const settings = this.deps.store.getCompanySettings();
    return settings;
  }

  private buildPdfLink(id: string): string {
    const base = process.env.UF_PUBLIC_BASE_URL?.trim();
    const path = `/wa/pdf/${id}`;
    if (base && base.length > 0) {
      const cleanBase = base.endsWith("/") ? base.slice(0, -1) : base;
      return `${cleanBase}${path}`;
    }
    return path;
  }

  private async handleIdle(sender: string, text: string): Promise<FlowResult> {
    const detected: DetectedIntent = detectIntentFromText(text);
    if (detected === "quote" || detected === "invoice") {
      const ctx: ConversationContext = {
        state: "collect_details",
        docType: detected,
        accumulatedText: hasDetails(text) ? text : undefined
      };
      this.setContext(sender, ctx);
      return this.handleCollectDetails(sender, text, ctx);
    }
    if (detected === "ambiguous") {
      this.setContext(sender, { state: "select_document_type" });
      const msg = renderClarification();
      await this.sendText(sender, msg);
      return { ok: true, intent: "unknown", state: "select_document_type", message: msg };
    }
    // greetings/help/unknown -> greet and stay idle/select doc
    const msg = renderGreeting();
    await this.sendText(sender, msg);
    this.setContext(sender, { state: "select_document_type" });
    return { ok: true, intent: "unknown", state: "select_document_type", message: msg };
  }

  private async handleSelectDocType(sender: string, text: string): Promise<FlowResult> {
    const detected = detectIntentFromText(text);
    if (detected === "quote" || detected === "invoice") {
      const ctx: ConversationContext = { state: "collect_details", docType: detected, accumulatedText: hasDetails(text) ? text : undefined };
      this.setContext(sender, ctx);
      return this.handleCollectDetails(sender, text, ctx);
    }
    const msg = renderClarification();
    await this.sendText(sender, msg);
    this.setContext(sender, { state: "select_document_type" });
    return { ok: true, intent: "unknown", state: "select_document_type", message: msg };
  }

  private async handleCollectDetails(sender: string, text: string, ctx: ConversationContext): Promise<FlowResult> {
    if (!ctx.docType) {
      const msg = renderClarification();
      await this.sendText(sender, msg);
      this.setContext(sender, { state: "select_document_type" });
      return { ok: true, intent: "unknown", state: "select_document_type", message: msg };
    }

    const settings = this.ensureSettings();
    if (!settings) {
      const message = buildSettingsMissingMessage();
      await this.sendText(sender, message);
      this.setContext(sender, { state: "idle" });
      return { ok: true, intent: ctx.docType, state: "idle", message };
    }

    if (!hasDetails(text) && !ctx.accumulatedText) {
      const templateMsg = ctx.docType === "quote" ? renderQuoteTemplateHelp() : renderInvoiceTemplateHelp();
      await this.sendText(sender, templateMsg);
      this.setContext(sender, { state: "collect_details", docType: ctx.docType });
      return { ok: true, intent: ctx.docType, state: "collect_details", message: templateMsg };
    }

    const accumulated = appendCompact(ctx.accumulatedText, text);
    // Simple refinement without LLM for small corrections
    if (ctx.draft && text.length <= 180) {
      const refined = applySimpleRefinement(ctx.draft, text);
      if (refined.changed && refined.draft) {
        const missingRequired = getMissingRequired(refined.draft);
        this.pending.set(sender, { type: refined.draft.documentType, draft: refined.draft, rawText: accumulated });
        this.setContext(sender, {
          state: missingRequired.length ? "collect_details" : "confirm_or_edit",
          docType: refined.draft.documentType,
          draft: refined.draft,
          accumulatedText: accumulated
        });
        if (missingRequired.length) {
          const msg = renderMissingFieldsPrompt(refined.draft, missingRequired);
          await this.sendText(sender, msg);
          return { ok: true, intent: refined.draft.documentType, state: "collect_details", message: msg, pendingType: refined.draft.documentType };
        }
        const preview = renderPreviewMessage(refined.draft);
        const sent = await this.sendText(sender, preview);
        if (!sent) {
          this.pending.delete(sender);
          this.setContext(sender, { state: "error" });
          return {
            ok: false,
            intent: refined.draft.documentType,
            state: "error",
            message: this.lastTokenIssue ? renderSenderConfigError() : "Bericht kon niet worden verzonden.",
            errorCode: "whatsapp_send_error"
          };
        }
        return {
          ok: true,
          intent: refined.draft.documentType,
          state: "draft_preview",
          message: preview,
          pendingType: refined.draft.documentType
        };
      }
    }

    const draftResult = await this.deps.draftService.createDraft(ctx.docType, accumulated);
    if (!draftResult.ok) {
      const timeout = draftResult.type === "llm_error" && isTimeoutIssue(draftResult.issues ?? draftResult.message);
      const message =
        draftResult.type === "llm_error"
          ? timeout
            ? "De AI lijkt nu even niet te reageren (timeout). Probeer het over een paar minuten opnieuw, of stuur een kortere beschrijving."
            : "Er ging iets mis bij het lezen van je gegevens. Stuur je tekst nog eens, of probeer het later opnieuw."
          : "Ik kon je gegevens niet goed lezen. Stuur: klantnaam + items (aantal x prijs ex btw + btw%).";
      logger.error({
        source: "whatsapp-flow",
        to: sender,
        error: draftResult.issues ?? draftResult.message,
        errorCode: draftResult.type,
        timeout
      });
      await this.sendText(sender, message);
      metrics.recordWhatsAppFlow({ state: "error" });
      this.setContext(sender, { state: "collect_details", docType: ctx.docType, accumulatedText: accumulated });
      return {
        ok: false,
        intent: ctx.docType,
        state: "error",
        message,
        error: draftResult.message,
        errorCode: draftResult.type
      };
    }

    const draft = draftResult.draft;
    const missingRequired = getMissingRequired(draft);
    this.pending.set(sender, { type: draft.documentType, draft, rawText: accumulated });
    this.setContext(sender, { state: missingRequired.length ? "collect_details" : "draft_preview", docType: draft.documentType, draft, accumulatedText: accumulated });

    if (missingRequired.length) {
      const msg = renderMissingFieldsPrompt(draft, missingRequired);
      await this.sendText(sender, msg);
      return { ok: true, intent: draft.documentType, state: "collect_details", message: msg, pendingType: draft.documentType };
    }

    const preview = renderPreviewMessage(draft);
    const sent = await this.sendText(sender, preview);
    if (!sent) {
      this.pending.delete(sender);
      this.setContext(sender, { state: "error" });
      return {
        ok: false,
        intent: draft.documentType,
        state: "error",
        message: this.lastTokenIssue ? renderSenderConfigError() : "Bericht kon niet worden verzonden.",
        errorCode: "whatsapp_send_error"
      };
    }
    this.setContext(sender, { state: "confirm_or_edit", docType: draft.documentType, draft, accumulatedText: accumulated });
    return {
      ok: true,
      intent: draft.documentType,
      state: "draft_preview",
      message: preview,
      pendingType: draft.documentType
    };
  }

  private async handleConfirmOrEdit(
    sender: string,
    text: string,
    ctx: ConversationContext
  ): Promise<FlowResult> {
    if (isConfirm(text)) {
      const pending = this.pending.get(sender);
      if (pending) {
        return this.confirmPending(sender, pending);
      }
    }

    // Treat anything else as refinement unless cancel/confirm handled earlier
    const newCtx: ConversationContext = {
      ...ctx,
      state: "collect_details",
      accumulatedText: appendCompact(ctx.accumulatedText, text)
    };
    this.setContext(sender, newCtx);
    return this.handleCollectDetails(sender, text, newCtx);
  }

  private async handleDone(sender: string, text: string): Promise<FlowResult> {
    const lower = text.trim().toLowerCase();
    if (lower.includes("offerte")) {
      const msg = renderGreeting("quote");
      this.setContext(sender, { state: "collect_details", docType: "quote" });
      await this.sendText(sender, msg);
      return { ok: true, intent: "quote", state: "collect_details", message: msg, pendingType: "quote" };
    }
    if (lower.includes("factuur")) {
      const msg = renderGreeting("invoice");
      this.setContext(sender, { state: "collect_details", docType: "invoice" });
      await this.sendText(sender, msg);
      return { ok: true, intent: "invoice", state: "collect_details", message: msg, pendingType: "invoice" };
    }
    if (STOP_KEYWORDS.includes(lower)) {
      const msg = "Prima, ik wacht hier tot je weer iets nodig hebt.";
      this.setContext(sender, { state: "idle" });
      await this.sendText(sender, msg);
      return { ok: true, intent: "unknown", state: "idle", message: msg };
    }
    const menu = renderPostDoneMenu();
    await this.sendText(sender, menu);
    this.setContext(sender, { state: "done" });
    return { ok: true, intent: "unknown", state: "done", message: menu };
  }

  private async confirmPending(sender: string, pending: PendingDraft): Promise<FlowResult> {
    const settings = this.ensureSettings();
    if (!settings) {
      const message = buildSettingsMissingMessage();
      await this.sendText(sender, message);
      metrics.recordWhatsAppFlow({ state: "idle" });
      return { ok: true, intent: "confirm", state: "idle", message };
    }

    try {
      if (pending.type === "quote") {
        const draft = pending.draft;
        const items = mapItems(draft.items);
        const totals = computeTotals(items);
        const quote: Quote = {
          id: `wa-quote-${Date.now()}`,
          documentType: "quote",
          date: draft.date ?? todayIso(),
          expiryDate: draft.expiryDate,
          supplier: settings,
          customer: {
            name: draft.customerName,
            email: draft.customerEmail,
            address: draft.customerAddress
              ? {
                  street: draft.customerAddress.street ?? "",
                  postalCode: draft.customerAddress.postalCode ?? "",
                  city: draft.customerAddress.city ?? "",
                  country: draft.customerAddress.country
                }
              : { street: "", postalCode: "", city: "" }
          },
          items,
          totals,
          currency: draft.currency ?? "EUR",
          language: draft.language ?? "nl",
          reference: draft.reference,
          notes: draft.notes,
          status: "sent",
          createdAt: new Date().toISOString()
        };

        const pdfId = quote.id;
        this.pdfs.set(pdfId, {
          buffer: await generateQuotePdf(quote),
          filename: `${quote.id}.pdf`,
          contentType: "application/pdf",
          kind: "quote"
        });
        this.deps.store.saveQuote?.(quote);
        this.pending.delete(sender);
        this.setContext(sender, { state: "done" });
        const link = this.buildPdfLink(pdfId);
        const message = renderPostQuoteOptions(totals.totalIncl, link);
        const sent = await this.sendText(sender, message);
        if (!sent) {
          return {
            ok: false,
            intent: "confirm",
            state: "error",
        message: this.lastTokenIssue ? renderSenderConfigError() : "Bericht kon niet worden verzonden.",
        errorCode: "whatsapp_send_error"
      };
    }
        metrics.recordWhatsAppFlow({ state: "confirmed" });
        return { ok: true, intent: "confirm", state: "confirmed", message };
      }

      // invoice
      const draft = pending.draft;
      const items = mapItems(draft.items);
      const totals = computeTotals(items);
      const invoiceDate = draft.invoiceDate ?? todayIso();
      const year = Number(invoiceDate.slice(0, 4));
      const invoiceNumber = Number.isFinite(year) ? this.deps.store.nextInvoiceNumber(year) : this.deps.store.nextInvoiceNumber(new Date().getFullYear());

      const invoice: Invoice = {
        id: `wa-invoice-${Date.now()}`,
        documentType: "invoice",
        invoiceNumber,
        invoiceDate,
        dueDate: draft.dueDate,
        supplier: settings,
        customer: {
          name: draft.customerName,
          email: draft.customerEmail,
          address: draft.customerAddress
            ? {
                street: draft.customerAddress.street ?? "",
                postalCode: draft.customerAddress.postalCode ?? "",
                city: draft.customerAddress.city ?? "",
                country: draft.customerAddress.country
              }
            : { street: "", postalCode: "", city: "" }
        },
        items,
        totals,
        currency: draft.currency ?? "EUR",
        language: draft.language ?? "nl",
        reference: draft.reference,
        relatedQuoteId: draft.relatedQuoteId,
        paymentTerms: draft.paymentTermsNotes ? { notes: draft.paymentTermsNotes } : undefined,
        notes: draft.notes,
        status: "sent",
        createdAt: new Date().toISOString()
      };

      const pdfBuffer = await generateInvoicePdf(invoice);
      const pdfId = invoice.id;
      this.pdfs.set(pdfId, {
        buffer: pdfBuffer,
        filename: `${invoice.invoiceNumber || invoice.id}.pdf`,
        contentType: "application/pdf",
        kind: "invoice"
      });
      this.deps.store.saveInvoice?.(invoice);
      this.pending.delete(sender);
      this.setContext(sender, { state: "done" });
      const link = this.buildPdfLink(pdfId);
      const message = renderPostInvoiceOptions(totals.totalIncl, link);
      const sent = await this.sendText(sender, message);
      if (!sent) {
        return {
          ok: false,
          intent: "confirm",
          state: "error",
          message: this.lastTokenIssue ? renderSenderConfigError() : "Bericht kon niet worden verzonden.",
          errorCode: "whatsapp_send_error"
        };
      }
      metrics.recordWhatsAppFlow({ state: "confirmed" });
      return { ok: true, intent: "confirm", state: "confirmed", message };
    } catch (err) {
      const message = "Er ging iets mis bij het afronden. Probeer het later opnieuw.";
      logger.error({
        source: "whatsapp-flow",
        to: sender,
        error: err instanceof Error ? err.message : String(err)
      });
      metrics.recordWhatsAppFlow({ state: "error" });
      return {
        ok: false,
        intent: "confirm",
        state: "error",
        message,
        error: err instanceof Error ? err.message : String(err)
      };
    }
  }

  private async cancelPending(sender: string, hadPending: boolean): Promise<FlowResult> {
    if (hadPending) {
      this.pending.delete(sender);
      const message = "Concept geannuleerd. Stuur opnieuw 'offerte ...' of 'factuur ...' om iets nieuws te starten.";
      await this.sendText(sender, message);
      metrics.recordWhatsAppFlow({ state: "cancelled" });
      return { ok: true, intent: "cancel", state: "cancelled", message };
    }
    const message = "Er staat geen concept open. Stuur 'offerte ...' of 'factuur ...' om te starten.";
    await this.sendText(sender, message);
    metrics.recordWhatsAppFlow({ state: "idle" });
    return { ok: true, intent: "cancel", state: "idle", message };
  }

  async handleIncoming(message: WhatsAppTextMessage): Promise<FlowResult> {
    const text = message.text.trim();
    const sender = message.from;
    const messageTime = parseTimestampMs(message.timestamp) ?? nowMs();

    // Idempotency guard
    if (message.messageId && hasProcessedId(this.processedIds, sender, message.messageId)) {
      logger.info({ source: "whatsapp-flow", to: sender, note: "duplicate_message", messageId: message.messageId });
      return { ok: true, intent: "unknown", state: this.getContext(sender).state, message: "", errorCode: "duplicate" };
    }

    let ctx = this.getContext(sender);

    // Time-based reset
    if (ctx.lastMessageAt !== undefined && messageTime - ctx.lastMessageAt > RESET_THRESHOLD_MS) {
      this.resetContext(sender);
      ctx = { state: "idle" };
    }

    // Explicit reset commands
    if (isResetCommand(text)) {
      this.resetContext(sender);
      const msg = renderGreeting();
      await this.sendText(sender, msg);
      this.setContext(sender, { state: "select_document_type", lastMessageAt: messageTime });
      if (message.messageId) addProcessedId(this.processedIds, sender, message.messageId);
      return { ok: true, intent: "unknown", state: "select_document_type", message: msg };
    }

    // Global cancel
    if (isCancel(text)) {
      this.pending.delete(sender);
      this.setContext(sender, { state: "idle" });
      const messageText = "Concept geannuleerd. Stuur 'offerte' of 'factuur' om opnieuw te starten.";
      await this.sendText(sender, messageText);
      metrics.recordWhatsAppFlow({ state: "cancelled" });
      return { ok: true, intent: "cancel", state: "cancelled", message: messageText };
    }

    // Global confirm only meaningful when we have a pending draft
    if (isConfirm(text) && (ctx.state === "draft_preview" || ctx.state === "confirm_or_edit") && this.pending.get(sender)) {
      const pending = this.pending.get(sender);
      if (pending) {
        return this.confirmPending(sender, pending);
      }
    }

    // Parse explicit settings intent
    const parsedIntent = parseIntent(text);
    if (parsedIntent === "settings") {
      const msg = renderSettingsReply();
      await this.sendText(sender, msg);
      this.setContext(sender, { state: "idle" });
      return { ok: true, intent: parsedIntent, state: "idle", message: msg };
    }

    let result: FlowResult;
    switch (ctx.state) {
      case "idle":
        result = await this.handleIdle(sender, text);
        break;
      case "select_document_type":
        result = await this.handleSelectDocType(sender, text);
        break;
      case "collect_details":
        result = await this.handleCollectDetails(sender, text, ctx);
        break;
      case "draft_preview":
      case "confirm_or_edit":
        result = await this.handleConfirmOrEdit(sender, text, ctx);
        break;
      case "done":
        result = await this.handleDone(sender, text);
        break;
      default:
        result = await this.handleIdle(sender, text);
        break;
    }

    // update last message and processed ids
    ctx = this.getContext(sender);
    this.setContext(sender, { ...ctx, lastMessageAt: messageTime });
    if (message.messageId) addProcessedId(this.processedIds, sender, message.messageId);
    return result;
  }
}

export function createWhatsAppFlow(deps: WhatsAppFlowDeps): WhatsAppFlow {
  return new WhatsAppFlow(deps);
}
