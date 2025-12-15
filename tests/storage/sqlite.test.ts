import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import Database from "better-sqlite3";
import { createSqliteStore } from "../../src/storage/sqlite";
import type { Quote, Invoice } from "../../src/domain/models";
import { computeTotals } from "../../src/domain/calculations";

let dbPath: string;

beforeEach(() => {
  dbPath = path.join(os.tmpdir(), `factuur-test-${Date.now()}-${Math.random()}.db`);
});

afterEach(() => {
  try {
    fs.unlinkSync(dbPath);
  } catch {
    // ignore
  }
});

describe("sqlite store", () => {
  it("stores and retrieves company settings", () => {
    const store = createSqliteStore(dbPath);
    const settings = {
      name: "Studio Oranje",
      address: { street: "Damrak 1", postalCode: "1012LG", city: "Amsterdam" },
      kvkNumber: "12345678",
      vatId: "NL123456789B01",
      iban: "NL00BANK0123456789",
      tenantId: "t-1"
    };
    expect(store.getCompanySettings()).toBeUndefined();
    store.setCompanySettings(settings);
    expect(store.getCompanySettings()).toEqual(settings);
    store.close();
  });

  it("increments invoice number per year", () => {
    const store = createSqliteStore(dbPath);
    const n1 = store.nextInvoiceNumber(2025);
    const n2 = store.nextInvoiceNumber(2025);
    expect(n1).toBe("2025-0001");
    expect(n2).toBe("2025-0002");
    store.close();
  });

  it("keeps sequences per year independently", () => {
    const store = createSqliteStore(dbPath);
    const n1 = store.nextInvoiceNumber(2025);
    const n2 = store.nextInvoiceNumber(2026);
    expect(n1).toBe("2025-0001");
    expect(n2).toBe("2026-0001");
    store.close();
  });

  it("persists settings and documents across reopen", () => {
    // first open/write
    {
      const store = createSqliteStore(dbPath);
      const settings = {
        name: "Studio Oranje",
        address: { street: "Damrak 1", postalCode: "1012LG", city: "Amsterdam" },
        kvkNumber: "12345678",
        vatId: "NL123456789B01",
        iban: "NL00BANK0123456789"
      };
      const items = [{ description: "Werk", quantity: 1, unitPriceExcl: 100, vatRate: 21 }];
      const totals = computeTotals(items);
      const quote: Quote = {
        id: "quote-persist",
        tenantId: "tenant-a",
        documentType: "quote",
        date: "2025-05-22",
        supplier: settings,
        customer: { name: "Persist Klant BV" },
        items,
        totals,
        currency: "EUR",
        language: "nl",
        status: "sent",
        createdAt: "2025-05-22T10:00:00Z"
      };
      const invoice: Invoice = {
        id: "invoice-persist",
        tenantId: "tenant-a",
        documentType: "invoice",
        invoiceNumber: "2025-0100",
        invoiceDate: "2025-05-22",
        supplier: settings,
        customer: quote.customer,
        items,
        totals,
        currency: "EUR",
        language: "nl",
        status: "sent",
        createdAt: "2025-05-22T10:00:00Z"
      };

      store.setCompanySettings(settings);
      store.saveQuote(quote);
      store.saveInvoice(invoice);
      store.close();
    }

    // reopen/read
    {
      const store = createSqliteStore(dbPath);
      const settingsAgain = store.getCompanySettings();
      const quotes = store.listQuotes();
      const invoices = store.listInvoices();

      expect(settingsAgain?.name).toBe("Studio Oranje");
      expect(quotes.some((q) => q.id === "quote-persist")).toBe(true);
      expect(invoices.some((inv) => inv.id === "invoice-persist")).toBe(true);

      store.close();
    }
  });

  it("saves and lists quotes and invoices", () => {
    const store = createSqliteStore(dbPath);
    const items = [{ description: "Werk", quantity: 2, unitPriceExcl: 50, vatRate: 21 }];
    const totals = computeTotals(items);
    const quote: Quote = {
      id: "quote-1",
      documentType: "quote",
      date: "2025-05-22",
      supplier: {
        name: "Studio Oranje",
        address: { street: "Damrak 1", postalCode: "1012LG", city: "Amsterdam" },
        kvkNumber: "12345678",
        vatId: "NL123456789B01",
        iban: "NL00BANK0123456789"
      },
      customer: { name: "Klant BV" },
      items,
      totals,
      currency: "EUR",
      language: "nl",
      status: "sent",
      createdAt: "2025-05-22T10:00:00Z"
    };
    const invoice: Invoice = {
      id: "invoice-1",
      documentType: "invoice",
      invoiceNumber: "2025-0001",
      invoiceDate: "2025-05-22",
      supplier: quote.supplier,
      customer: quote.customer,
      items,
      totals,
      currency: "EUR",
      language: "nl",
      status: "sent",
      createdAt: "2025-05-22T10:00:00Z"
    };
    store.saveQuote(quote);
    store.saveInvoice(invoice);
    const quotes = store.listQuotes();
    const invoices = store.listInvoices();
    expect(quotes).toHaveLength(1);
    expect(invoices).toHaveLength(1);
    expect(quotes[0].id).toBe("quote-1");
    expect(invoices[0].invoiceNumber).toBe("2025-0001");
    store.close();
  });

  it("stores tenantId when provided and leaves it undefined otherwise", () => {
    const store = createSqliteStore(dbPath);
    const items = [{ description: "Werk", quantity: 1, unitPriceExcl: 100, vatRate: 21 }];
    const totals = computeTotals(items);
    const quoteA: Quote = {
      id: "quote-tenant",
      tenantId: "tenant-x",
      documentType: "quote",
      date: "2025-05-22",
      supplier: {
        name: "Studio Oranje",
        address: { street: "Damrak 1", postalCode: "1012LG", city: "Amsterdam" },
        kvkNumber: "12345678",
        vatId: "NL123456789B01",
        iban: "NL00BANK0123456789"
      },
      customer: { name: "Klant BV" },
      items,
      totals,
      currency: "EUR",
      language: "nl",
      status: "sent",
      createdAt: "2025-05-22T10:00:00Z"
    };
    const quoteB: Quote = { ...quoteA, id: "quote-no-tenant", tenantId: undefined };
    store.saveQuote(quoteA);
    store.saveQuote(quoteB);
    const quotes = store.listQuotes();
    expect(quotes.find((q) => q.id === "quote-tenant")?.tenantId).toBe("tenant-x");
    expect(quotes.find((q) => q.id === "quote-no-tenant")?.tenantId).toBeUndefined();
    store.close();
  });

  it("deletes quotes/invoices older than cutoff and respects tenant filter", () => {
    const store = createSqliteStore(dbPath);
    const items = [{ description: "Werk", quantity: 1, unitPriceExcl: 100, vatRate: 21 }];
    const totals = computeTotals(items);
    const oldDate = "2020-01-01T00:00:00Z";
    const recentDate = new Date().toISOString();
    store.saveQuote({
      id: "old-quote",
      tenantId: "tenant-clean",
      documentType: "quote",
      date: "2024-01-01",
      supplier: {
        name: "Studio Oranje",
        address: { street: "Damrak 1", postalCode: "1012LG", city: "Amsterdam" },
        kvkNumber: "12345678",
        vatId: "NL123456789B01",
        iban: "NL00BANK0123456789"
      },
      customer: { name: "Klant BV" },
      items,
      totals,
      currency: "EUR",
      language: "nl",
      status: "sent",
      createdAt: oldDate
    });
    store.saveQuote({
      id: "recent-quote",
      documentType: "quote",
      date: "2025-01-01",
      supplier: {
        name: "Studio Oranje",
        address: { street: "Damrak 1", postalCode: "1012LG", city: "Amsterdam" },
        kvkNumber: "12345678",
        vatId: "NL123456789B01",
        iban: "NL00BANK0123456789"
      },
      customer: { name: "Klant BV" },
      items,
      totals,
      currency: "EUR",
      language: "nl",
      status: "sent",
      createdAt: recentDate
    });
    store.saveInvoice({
      id: "old-invoice",
      tenantId: "tenant-clean",
      documentType: "invoice",
      invoiceNumber: "2024-0001",
      invoiceDate: "2024-01-01",
      supplier: {
        name: "Studio Oranje",
        address: { street: "Damrak 1", postalCode: "1012LG", city: "Amsterdam" },
        kvkNumber: "12345678",
        vatId: "NL123456789B01",
        iban: "NL00BANK0123456789"
      },
      customer: { name: "Klant BV" },
      items,
      totals,
      currency: "EUR",
      language: "nl",
      status: "sent",
      createdAt: oldDate
    });
    store.saveInvoice({
      id: "recent-invoice",
      documentType: "invoice",
      invoiceNumber: "2025-0001",
      invoiceDate: "2025-01-01",
      supplier: {
        name: "Studio Oranje",
        address: { street: "Damrak 1", postalCode: "1012LG", city: "Amsterdam" },
        kvkNumber: "12345678",
        vatId: "NL123456789B01",
        iban: "NL00BANK0123456789"
      },
      customer: { name: "Klant BV" },
      items,
      totals,
      currency: "EUR",
      language: "nl",
      status: "sent",
      createdAt: recentDate
    });

    const deletedQuotes = store.deleteQuotesOlderThan(200, "tenant-clean");
    const deletedInvoices = store.deleteInvoicesOlderThan(200, "tenant-clean");

    expect(deletedQuotes).toBe(1);
    expect(deletedInvoices).toBe(1);
    const remainingQuotes = store.listQuotes();
    const remainingInvoices = store.listInvoices();
    expect(remainingQuotes.some((q) => q.id === "old-quote")).toBe(false);
    expect(remainingInvoices.some((i) => i.id === "old-invoice")).toBe(false);
    expect(remainingQuotes.some((q) => q.id === "recent-quote")).toBe(true);
    expect(remainingInvoices.some((i) => i.id === "recent-invoice")).toBe(true);
    store.close();
  });

  it("runs migrations and sets schema version to latest", () => {
    const store = createSqliteStore(dbPath);
    store.close();

    const db = new Database(dbPath);
    const meta = db.prepare("SELECT version FROM schema_meta WHERE id = 1").get() as { version: number };
    expect(meta.version).toBe(2);
    const quoteColumns = db.prepare("PRAGMA table_info(quotes)").all() as Array<{ name: string }>;
    expect(quoteColumns.some((c) => c.name === "tenant_id")).toBe(true);
    db.close();
  });

  it("upgrades from version 1 without tenant columns", () => {
    // create legacy schema and set version to 1 manually
    {
      const db = new Database(dbPath);
      db.exec(`
        CREATE TABLE schema_meta (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL);
        INSERT INTO schema_meta (id, version) VALUES (1, 1);
        CREATE TABLE quotes (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_at TEXT NOT NULL);
        CREATE TABLE invoices (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_at TEXT NOT NULL);
        CREATE TABLE company_settings (key TEXT PRIMARY KEY, data TEXT NOT NULL);
        CREATE TABLE invoice_sequences (year INTEGER PRIMARY KEY, last_seq INTEGER NOT NULL);
      `);
      db.close();
    }

    const store = createSqliteStore(dbPath);
    store.close();

    const db = new Database(dbPath);
    const meta = db.prepare("SELECT version FROM schema_meta WHERE id = 1").get() as { version: number };
    expect(meta.version).toBe(2);
    const quoteColumns = db.prepare("PRAGMA table_info(quotes)").all() as Array<{ name: string }>;
    expect(quoteColumns.some((c) => c.name === "tenant_id")).toBe(true);
    db.close();
  });
});
