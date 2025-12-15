#!/usr/bin/env node
/**
 * Uurtje-Factuurtje CLI (Phase 1)
 *
 * Commands:
 *   settings <settings.json>
 *   quote <quote-input.json>
 *   invoice <invoice-input.json>
 *
 * Uses:
  *   - createStoreFromEnv() (SQLite if UF_DB_PATH is set, else in-memory)
  *   - computeTotals()
  *   - generateQuotePdf()
  *   - generateInvoicePdf()
 */
import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { z } from "zod";
import { createStoreFromEnv } from "../src/storage";
import type { CompanySettings, Customer, Invoice, LineItem, Quote } from "../src/domain/models";
import { computeTotals } from "../src/domain/calculations";
import { generateQuotePdf } from "../src/pdf/quote";
import { generateInvoicePdf } from "../src/pdf/invoice";

type QuoteInput = {
  customer: Customer;
  items: LineItem[];
  date?: string;
  currency?: string;
  language?: string;
};

type InvoiceInput = {
  customer: Customer;
  items: LineItem[];
  invoiceDate?: string;
  dueDate?: string;
  currency?: string;
  language?: string;
  invoiceNumber?: string;
};

const vatRateSchema = z.union([z.literal(0), z.literal(9), z.literal(21)]);
const lineItemSchema = z.object({
  description: z.string().min(1),
  quantity: z.number(),
  unitPriceExcl: z.number(),
  vatRate: vatRateSchema,
  serviceDate: z.string().optional(),
  servicePeriod: z
    .object({
      from: z.string(),
      to: z.string()
    })
    .optional()
});

const customerSchema = z.object({
  name: z.string().min(1),
  address: z
    .object({
      street: z.string().optional(),
      postalCode: z.string().optional(),
      city: z.string().optional(),
      country: z.string().optional()
    })
    .optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  referenceCode: z.string().optional()
});

const quoteInputSchema = z.object({
  customer: customerSchema,
  items: z.array(lineItemSchema).min(1),
  date: z.string().optional(),
  currency: z.literal("EUR").optional(),
  language: z.union([z.literal("nl"), z.literal("en")]).optional()
});

const invoiceInputSchema = z.object({
  customer: customerSchema,
  items: z.array(lineItemSchema).min(1),
  invoiceDate: z.string().optional(),
  dueDate: z.string().optional(),
  currency: z.literal("EUR").optional(),
  language: z.union([z.literal("nl"), z.literal("en")]).optional(),
  invoiceNumber: z.string().optional()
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
  defaultVatRate: vatRateSchema.optional(),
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

function failValidation(message: string, issues?: unknown): void {
  // eslint-disable-next-line no-console
  console.error(`❌ ${message}`);
  if (issues) {
    // eslint-disable-next-line no-console
    console.error(issues);
  }
  process.exitCode = 1;
}

function printHelp(): void {
  // eslint-disable-next-line no-console
  console.log(`
Uurtje-Factuurtje CLI (Phase 1)

Usage:
  # Configure company settings
  npm run cli -- settings path/to/settings.json

  # Create a quote PDF from JSON payload
  npm run cli -- quote path/to/quote-input.json

  # Create an invoice PDF from JSON payload
  npm run cli -- invoice path/to/invoice-input.json

  # Cleanup old quotes/invoices (in days, SQLite only)
  npm run cli -- cleanup 90

Environment:
  UF_DB_PATH=/path/to/factuur.db   # use SQLite store (defaults to ./data/factuur.db if not set)
  (if not set, an in-memory store is used and data will not persist)

JSON schemas (simplified):
  settings.json ~ CompanySettings
  quote-input.json:
    {
      "customer": { ... },
      "items": [ { "description": "", "quantity": 2, "unitPriceExcl": 50, "vatRate": 21 } ],
      "date": "2025-12-01",
      "currency": "EUR",
      "language": "nl"
    }

  invoice-input.json:
    {
      "customer": { ... },
      "items": [ ... ],
      "invoiceDate": "2025-12-01",
      "dueDate": "2025-12-31",
      "currency": "EUR",
      "language": "nl",
      "invoiceNumber": "2025-0001"   // optional, auto-assigned otherwise
    }
`);
}

function ensureOutDir(baseDir: string): string {
  const outDir = path.resolve(baseDir, "out");
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }
  return outDir;
}

function nowTimestamp(): string {
  const d = new Date();
  const pad = (n: number) => n.toString().padStart(2, "0");
  const yyyy = d.getFullYear();
  const mm = pad(d.getMonth() + 1);
  const dd = pad(d.getDate());
  const hh = pad(d.getHours());
  const mi = pad(d.getMinutes());
  const ss = pad(d.getSeconds());
  return `${yyyy}${mm}${dd}-${hh}${mi}${ss}`;
}

function parseYearFromDate(date: string | undefined): number {
  if (!date || date.length < 4) {
    return new Date().getFullYear();
  }
  const year = Number.parseInt(date.slice(0, 4), 10);
  return Number.isNaN(year) ? new Date().getFullYear() : year;
}

async function handleSettings(jsonPath: string): Promise<void> {
  const raw = await fsPromises.readFile(jsonPath, "utf8");
  const settings = JSON.parse(raw) as CompanySettings;

  const parsed = companySettingsSchema.safeParse(settings);
  if (!parsed.success) {
    failValidation("Invalid company settings JSON.", parsed.error.flatten());
    return;
  }

  const store = createStoreFromEnv();
  try {
    store.setCompanySettings(parsed.data);
    // eslint-disable-next-line no-console
    console.log("✅ Company settings saved.");
  } finally {
    store.close?.();
  }
}

async function handleQuote(jsonPath: string, baseDir: string): Promise<void> {
  const raw = await fsPromises.readFile(jsonPath, "utf8");
  const input = JSON.parse(raw) as QuoteInput;

  const parsed = quoteInputSchema.safeParse(input);
  if (!parsed.success) {
    failValidation("Invalid quote input JSON.", parsed.error.flatten());
    return;
  }

  const store = createStoreFromEnv();
  try {
    const settings = store.getCompanySettings();
    if (!settings) {
      // eslint-disable-next-line no-console
      console.error("❌ Missing company settings. Run: npm run cli -- settings <settings.json>");
      process.exitCode = 1;
      return;
    }

    const totals = computeTotals(parsed.data.items);
    const quote: Quote = {
      id: `cli-quote-${nowTimestamp()}`,
      documentType: "quote",
      date: parsed.data.date ?? new Date().toISOString().slice(0, 10),
      supplier: settings,
      customer: parsed.data.customer,
      items: parsed.data.items,
      totals,
      currency: parsed.data.currency ?? "EUR",
      language: parsed.data.language ?? "nl",
      status: "sent",
      createdAt: new Date().toISOString()
    };

    store.saveQuote?.(quote);

    const pdfBytes = await generateQuotePdf(quote);
    const outDir = ensureOutDir(baseDir);
    const filePath = path.join(outDir, `${quote.id}.pdf`);
    await fsPromises.writeFile(filePath, pdfBytes);

    // eslint-disable-next-line no-console
    console.log(`✅ Quote PDF written to: ${filePath}`);
  } finally {
    store.close?.();
  }
}

async function handleInvoice(jsonPath: string, baseDir: string): Promise<void> {
  const raw = await fsPromises.readFile(jsonPath, "utf8");
  const input = JSON.parse(raw) as InvoiceInput;

  const parsed = invoiceInputSchema.safeParse(input);
  if (!parsed.success) {
    failValidation("Invalid invoice input JSON.", parsed.error.flatten());
    return;
  }

  const store = createStoreFromEnv();
  try {
    const settings = store.getCompanySettings();
    if (!settings) {
      // eslint-disable-next-line no-console
      console.error("❌ Missing company settings. Run: npm run cli -- settings <settings.json>");
      process.exitCode = 1;
      return;
    }

    const invoiceDate = parsed.data.invoiceDate ?? new Date().toISOString().slice(0, 10);
    const year = parseYearFromDate(invoiceDate);
    const invoiceNumber = parsed.data.invoiceNumber ?? store.nextInvoiceNumber(year);
    const totals = computeTotals(parsed.data.items);

    const invoice: Invoice = {
      id: `cli-invoice-${invoiceNumber}`,
      documentType: "invoice",
      invoiceNumber,
      invoiceDate,
      supplier: settings,
      customer: parsed.data.customer,
      items: parsed.data.items,
      totals,
      currency: parsed.data.currency ?? "EUR",
      language: parsed.data.language ?? "nl",
      status: "sent",
      createdAt: new Date().toISOString(),
      dueDate: parsed.data.dueDate
    };

    store.saveInvoice?.(invoice);

    const pdfBytes = await generateInvoicePdf(invoice);
    const outDir = ensureOutDir(baseDir);
    const filePath = path.join(outDir, `${invoice.id}.pdf`);
    await fsPromises.writeFile(filePath, pdfBytes);

    // eslint-disable-next-line no-console
    console.log(`✅ Invoice PDF written to: ${filePath}`);
  } finally {
    store.close?.();
  }
}

async function handleCleanup(days: number): Promise<void> {
  if (!Number.isFinite(days) || days <= 0) {
    // eslint-disable-next-line no-console
    console.error("❌ Cleanup requires a positive number of days (e.g., npm run cli -- cleanup 90).");
    process.exitCode = 1;
    return;
  }
  const store = createStoreFromEnv();
  try {
    const deleteQuotes = store.deleteQuotesOlderThan?.(days);
    const deleteInvoices = store.deleteInvoicesOlderThan?.(days);
    // eslint-disable-next-line no-console
    console.log(
      `✅ Cleanup done. Deleted quotes: ${deleteQuotes ?? 0}, invoices: ${deleteInvoices ?? 0}, older than ${days} day(s).`
    );
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("❌ Cleanup failed:", err);
    process.exitCode = 1;
  } finally {
    store.close?.();
  }
}

export async function runCli(argv: string[], options?: { baseDir?: string }): Promise<number | void> {
  const [command, jsonPath] = argv;
  if (!command || command === "--help" || command === "-h" || command === "help") {
    printHelp();
    return 0;
  }

  if (command === "cleanup") {
    const days = Number(jsonPath);
    return handleCleanup(days);
  }

  const baseDir = options?.baseDir ?? process.cwd();

  if (!jsonPath) {
    // eslint-disable-next-line no-console
    console.error("❌ Missing JSON file path.");
    printHelp();
    process.exitCode = 1;
    return 1;
  }

  const absPath = path.resolve(baseDir, jsonPath);

  if (!fs.existsSync(absPath)) {
    // eslint-disable-next-line no-console
    console.error(`❌ File not found: ${absPath}`);
    process.exitCode = 1;
    return 1;
  }

  switch (command) {
    case "settings":
      return handleSettings(absPath as string);
    case "quote":
      return handleQuote(absPath, baseDir);
    case "invoice":
      return handleInvoice(absPath, baseDir);
    default:
      // eslint-disable-next-line no-console
      console.error(`❌ Unknown command: ${command}`);
      printHelp();
      process.exitCode = 1;
      return 1;
  }
}

const isMain = typeof require !== "undefined" && require.main === module;

if (isMain) {
  runCli(process.argv.slice(2)).catch((err) => {
    // eslint-disable-next-line no-console
    console.error("❌ CLI error:", err);
    process.exitCode = 1;
  });
}
