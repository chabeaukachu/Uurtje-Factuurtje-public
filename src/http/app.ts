import express, { type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { DraftService } from "../llm/service";
import type { LLMClient } from "../llm/client";
import type { DraftMode } from "../llm/prompts";
import type { AppStore } from "../storage";
import { createInMemoryStore } from "../storage/memory";
import { computeTotals } from "../domain/calculations";
import { generateQuotePdf } from "../pdf/quote";
import { generateInvoicePdf } from "../pdf/invoice";
import type { DraftResult } from "../llm/result";
import type { Invoice, Quote } from "../domain/models";
import { errorHandler, requestLogger } from "../server/middleware/logging";
import { logger } from "../server/logger";
import { createWhatsAppSenderFromEnv } from "../interface/whatsapp-sender";
import { createWhatsAppFlow } from "../interface/whatsapp-flow";
import { createWhatsAppRateLimiterFromEnv } from "../interface/whatsapp-rate-limit";
import { createApiKeyAuthMiddlewareFromEnv } from "../server/middleware/auth";
import { createHttpRateLimiterFromEnv, createHttpRateLimitMiddleware } from "../server/middleware/http-rate-limit";
import { metrics } from "../server/metrics";
import { renderInvoiceHtml, renderQuoteHtml } from "./preview-template";
import { checkLlmHealth } from "../llm/healthcheck";
import type { LLMProvider } from "../llm/factory";

const addressSchema = z.object({
  street: z.string().optional(),
  postalCode: z.string().optional(),
  city: z.string().optional(),
  country: z.string().optional()
});

const companySettingsSchema = z.object({
  name: z.string().min(1),
  address: z.object({
    street: z.string().min(1),
    postalCode: z.string().min(1),
    city: z.string().min(1),
    country: z.string().optional()
  }),
  kvkNumber: z.string().min(1),
  vatId: z.string().min(1),
  iban: z.string().min(1),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  logoUrl: z.string().url().optional(),
  accentColor: z.string().optional(),
  footerNote: z.string().optional(),
  defaultVatRate: z.union([z.literal(0), z.literal(9), z.literal(21)]).optional(),
  defaultPaymentTerms: z
    .object({
      days: z.number().optional(),
      dueDateOverride: z.string().optional(),
      notes: z.string().optional()
    })
    .optional(),
  defaultCurrency: z.literal("EUR").optional(),
  defaultLanguage: z.union([z.literal("nl"), z.literal("en")]).optional()
});

const lineItemSchema = z.object({
  description: z.string().min(1),
  quantity: z.number(),
  unitPriceExcl: z.number(),
  vatRate: z.union([z.literal(0), z.literal(9), z.literal(21)]),
  notes: z.string().optional(),
  serviceDate: z.string().optional(),
  servicePeriod: z
    .object({
      from: z.string(),
      to: z.string()
    })
    .optional()
});

const quoteConfirmSchema = z.object({
  quoteNumber: z.string().optional(),
  date: z.string(),
  expiryDate: z.string().optional(),
  reference: z.string().optional(),
  notes: z.string().optional(),
  legalNotes: z.array(z.string()).optional(),
  language: z.union([z.literal("nl"), z.literal("en")]).optional(),
  customer: z.object({
    name: z.string().min(1),
    address: addressSchema.optional(),
    email: z.string().email().optional(),
    phone: z.string().optional(),
    referenceCode: z.string().optional()
  }),
  items: z.array(lineItemSchema).min(1)
});

const invoiceConfirmSchema = z.object({
  invoiceNumber: z.string().optional(),
  invoiceDate: z.string(),
  dueDate: z.string().optional(),
  reference: z.string().optional(),
  relatedQuoteId: z.string().optional(),
  notes: z.string().optional(),
  legalNotes: z.array(z.string()).optional(),
  language: z.union([z.literal("nl"), z.literal("en")]).optional(),
  customer: z.object({
    name: z.string().min(1),
    address: addressSchema.optional(),
    email: z.string().email().optional(),
    phone: z.string().optional(),
    referenceCode: z.string().optional()
  }),
  items: z.array(lineItemSchema).min(1)
});

const draftRequestSchema = z.object({
  text: z.string().min(1)
});

// DraftResult to HTTP status mapping:
// - llm_error -> 502
// - json_error, validation_error -> 400
function mapDraftResultToHttp(res: Response, result: DraftResult) {
  if (result.ok) {
    return res.status(200).json(result);
  }
  const status = result.type === "llm_error" ? 502 : 400;
  return res.status(status).json(result);
}

// Throws when settings are missing; confirm endpoints guard with try/catch.
function requireSettings(store: InMemoryStore) {
  const settings = store.getCompanySettings();
  if (!settings) {
    throw new Error("Company settings not configured");
  }
  return settings;
}

// Extracts year from ISO-like yyyy-mm-dd string, guards against NaN.
function safeParseDateYear(value: string): number | undefined {
  const yearPart = value.slice(0, 4);
  const parsed = Number(yearPart);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export interface AppDeps {
  llmClient: LLMClient;
  store?: AppStore;
  modelHint?: string;
  llmProvider?: LLMProvider;
}

export function createApp(deps: AppDeps) {
  const app = express();
  app.use(express.json());
  app.use(requestLogger);

  const store = deps.store ?? createInMemoryStore();
  const draftService = new DraftService(deps.llmClient, deps.modelHint);
  const whatsappSender = createWhatsAppSenderFromEnv();
  const whatsappFlow = createWhatsAppFlow({ draftService, store, sender: whatsappSender });
  const whatsappRateLimiter = createWhatsAppRateLimiterFromEnv();
  const apiKeyAuth = createApiKeyAuthMiddlewareFromEnv();
  const httpRateLimiter = createHttpRateLimiterFromEnv();
  const httpRateLimitMiddleware = createHttpRateLimitMiddleware(httpRateLimiter, process.env.UF_API_KEY);
  const llmProvider = deps.llmProvider ?? "console";

  app.get("/health/llm", apiKeyAuth, async (req, res) => {
    const result = await checkLlmHealth(deps.llmClient, { provider: llmProvider, modelHint: deps.modelHint });
    const status = result.ok ? 200 : 503;
    return res.status(status).json(result);
  });

  app.post("/api/settings", apiKeyAuth, httpRateLimitMiddleware, (req, res) => {
    const parsed = companySettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "invalid_settings", issues: parsed.error.flatten() });
    }
    store.setCompanySettings(parsed.data);
    return res.status(200).json({ ok: true, settings: parsed.data });
  });

  const quoteDraftHandler = async (req: Request, res: Response) => {
    const parsed = draftRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, type: "validation_error", issues: parsed.error.flatten() });
    }
    const result = await draftService.createDraft("quote", parsed.data.text);
    return mapDraftResultToHttp(res, result);
  };
  app.post("/api/quote/draft", apiKeyAuth, httpRateLimitMiddleware, quoteDraftHandler);

  const quoteConfirmHandler = async (req: Request, res: Response) => {
    try {
      const settings = requireSettings(store);
      const parsed = quoteConfirmSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "invalid_quote", issues: parsed.error.flatten() });
      }
      const { customer, items, ...rest } = parsed.data;
      const totals = computeTotals(items);
      const quote: Quote = {
        id: `quote-${Date.now()}`,
        documentType: "quote",
        supplier: settings,
        customer,
        items,
        totals,
        currency: "EUR",
        language: rest.language ?? "nl",
        status: "sent",
        createdAt: new Date().toISOString(),
        ...rest
      };
      const pdfBuffer = await generateQuotePdf(quote);
      return res.status(200).json({
        ok: true,
        quote,
        pdfBase64: Buffer.from(pdfBuffer).toString("base64")
      });
    } catch (err) {
      if ((err as Error).message === "Company settings not configured") {
        return res.status(400).json({ error: "missing_settings" });
      }
      return res.status(500).json({ error: "internal_error" });
    }
  };
  app.post("/api/quote/confirm", apiKeyAuth, httpRateLimitMiddleware, quoteConfirmHandler);

  const invoiceDraftHandler = async (req: Request, res: Response) => {
    const parsed = draftRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, type: "validation_error", issues: parsed.error.flatten() });
    }
    const result = await draftService.createDraft("invoice", parsed.data.text);
    return mapDraftResultToHttp(res, result);
  };
  app.post("/api/invoice/draft", apiKeyAuth, httpRateLimitMiddleware, invoiceDraftHandler);

  const invoiceConfirmHandler = async (req: Request, res: Response) => {
    try {
      const settings = requireSettings(store);
      const parsed = invoiceConfirmSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "invalid_invoice", issues: parsed.error.flatten() });
      }
      const { customer, items, invoiceDate, invoiceNumber, ...rest } = parsed.data;
      const totals = computeTotals(items);
      const year = safeParseDateYear(invoiceDate);
      if (!year) {
        return res.status(400).json({ error: "invalid_invoice_date" });
      }
      const number = invoiceNumber ?? store.nextInvoiceNumber(year);
      const invoice: Invoice = {
        id: `invoice-${Date.now()}`,
        documentType: "invoice",
        invoiceNumber: number,
        invoiceDate,
        supplier: settings,
        customer,
        items,
        totals,
        currency: "EUR",
        language: rest.language ?? "nl",
        status: "sent",
        createdAt: new Date().toISOString(),
        ...rest
      };
      const pdfBuffer = await generateInvoicePdf(invoice);
      return res.status(200).json({
        ok: true,
        invoice,
        pdfBase64: Buffer.from(pdfBuffer).toString("base64")
      });
    } catch (err) {
      if ((err as Error).message === "Company settings not configured") {
        return res.status(400).json({ error: "missing_settings" });
      }
      return res.status(500).json({ error: "internal_error" });
    }
  };
  app.post("/api/invoice/confirm", apiKeyAuth, httpRateLimitMiddleware, invoiceConfirmHandler);

  // Aliases for backlog naming (/quote/* and /invoice/*) without breaking /api/* routes.
  app.post("/quote/draft", apiKeyAuth, httpRateLimitMiddleware, quoteDraftHandler);
  app.post("/invoice/draft", apiKeyAuth, httpRateLimitMiddleware, invoiceDraftHandler);
  app.post("/quote/pdf", apiKeyAuth, httpRateLimitMiddleware, quoteConfirmHandler);
  app.post("/invoice/pdf", apiKeyAuth, httpRateLimitMiddleware, invoiceConfirmHandler);

  // WhatsApp Cloud webhook (verification + intake)
  app.get("/webhook/whatsapp", (req, res) => {
    const mode = req.query["hub.mode"];
    const token = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];
    const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;

    if (mode === "subscribe" && verifyToken && token === verifyToken && typeof challenge === "string") {
      return res.status(200).send(challenge);
    }
    return res.sendStatus(403);
  });

  app.post("/webhook/whatsapp", (req, res) => {
    const entry = Array.isArray(req.body?.entry) ? req.body.entry[0] : undefined;
    const change = Array.isArray(entry?.changes) ? entry.changes[0] : undefined;
    const value = change?.value;
    const message = Array.isArray(value?.messages) ? value.messages[0] : undefined;
    const businessNumberId = value?.metadata?.phone_number_id as string | undefined;

    if (!message || message.type !== "text" || !message.text?.body || !message.from) {
      logger.warn({
        source: "whatsapp-webhook",
        reason: "ignored_payload",
        hasMessage: Boolean(message),
        messageType: message?.type
      });
      metrics.recordWhatsAppWebhook({ ignored: true });
      return res.status(200).json({ ok: true, ignored: true });
    }

    if (businessNumberId && message.from === businessNumberId) {
      logger.info({
        source: "whatsapp-webhook",
        reason: "ignored_echo",
        from: message.from
      });
      return res.status(200).json({ ok: true, ignored: true });
    }

    const from = message.from as string;
    const text = message.text.body as string;
    const messageId = (message.id as string | undefined) ?? undefined;
    const timestamp = (message.timestamp as string | undefined) ?? undefined;

    if (whatsappRateLimiter) {
      const rate = whatsappRateLimiter.check(from);
      if (!rate.allowed) {
        const rateMsg =
          "Je stuurt nu even iets te veel berichten achter elkaar. Wacht een minuut en probeer het dan opnieuw.";
        if (whatsappSender) {
          void whatsappSender.sendText({ to: from, body: rateMsg });
        } else {
          logger.info({ source: "whatsapp-rate-limit", to: from, note: "sender_not_configured", message: rateMsg });
        }
        metrics.recordWhatsAppWebhook({ rateLimited: true });
        return res.status(200).json({ ok: true, rateLimited: true });
      }
    }

    whatsappFlow
      .handleIncoming({ from, text, messageId, timestamp })
      .then((result) => {
        metrics.recordWhatsAppWebhook({ handled: true });
        logger.info({
          source: "whatsapp-webhook",
          reason: "handled_text",
          intent: result.intent,
          state: result.state,
          to: from
        });
        if (result.errorCode === "duplicate") {
          return res.status(200).json({ ok: true, duplicate: true });
        }
        return res.status(200).json({ ok: true, intent: result.intent, state: result.state });
      })
      .catch((err) => {
        logger.error({
          source: "whatsapp-webhook",
          reason: "flow_error",
          error: err instanceof Error ? err.message : String(err)
        });
        return res.status(200).json({ ok: false, error: "flow_error" });
      });
  });

  // Serve WhatsApp-generated PDFs
  app.get("/wa/pdf/:id", (req, res) => {
    const pdf = whatsappFlow.getPdf(req.params.id);
    if (!pdf) {
      return res.sendStatus(404);
    }
    res.setHeader("Content-Type", pdf.contentType);
    res.setHeader("Content-Disposition", `inline; filename="${pdf.filename}"`);
    return res.status(200).send(pdf.buffer);
  });

  const metricsEnabled = (process.env.UF_METRICS_LITE_ENABLED ?? "").toLowerCase() === "true";
  if (metricsEnabled) {
    app.get("/metrics-lite", apiKeyAuth, (_req, res) => {
      return res.status(200).json(metrics.snapshot());
    });
  } else {
    app.get("/metrics-lite", (_req, res) => res.status(404).json({ error: "metrics_disabled" }));
  }

  const htmlPreviewEnabled = (process.env.UF_HTML_PREVIEW_ENABLED ?? "").toLowerCase() === "true";

  app.get("/preview/:kind/:id", apiKeyAuth, (req, res) => {
    if (!htmlPreviewEnabled) {
      return res.status(404).json({ error: "not_found" });
    }
    const kind = req.params.kind;
    if (kind !== "quote" && kind !== "invoice") {
      return res.status(400).json({ error: "invalid_kind" });
    }
    const settings = store.getCompanySettings();
    if (!settings) {
      return res.status(404).json({ error: "not_found" });
    }

    if (kind === "quote") {
      const quotes = store.listQuotes?.() ?? [];
      const quote = quotes.find((q) => q.id === req.params.id);
      if (!quote) {
        return res.status(404).json({ error: "not_found" });
      }
      const html = renderQuoteHtml(quote);
      return res.status(200).type("html").send(html);
    }

    const invoices = store.listInvoices?.() ?? [];
    const invoice = invoices.find((i) => i.id === req.params.id);
    if (!invoice) {
      return res.status(404).json({ error: "not_found" });
    }
    const html = renderInvoiceHtml(invoice);
    return res.status(200).type("html").send(html);
  });

  // Generic error handler fallback
  app.use(errorHandler);

  return app;
}
