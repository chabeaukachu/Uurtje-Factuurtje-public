import { describe, it, expect, afterEach, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { runCli } from "../../scripts/cli";
import { createSqliteStore } from "../../src/storage/sqlite";
import { computeTotals } from "../../src/domain/calculations";
import * as pdfQuote from "../../src/pdf/quote";

const originalEnv = { ...process.env };

function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "factuur-cli-"));
}

describe("CLI happy paths", () => {
  let workdir: string;

  afterEach(() => {
    process.env = { ...originalEnv };
    process.exitCode = undefined;
    if (workdir && fs.existsSync(workdir)) {
      fs.rmSync(workdir, { recursive: true, force: true });
    }
    vi.restoreAllMocks();
  });

  it("runs settings then quote using SQLite store and writes PDF", async () => {
    workdir = tempDir();
    const settingsPath = path.join(workdir, "settings.json");
    fs.writeFileSync(
      settingsPath,
      JSON.stringify({
        name: "Studio Oranje",
        address: { street: "Damrak 1", postalCode: "1012LG", city: "Amsterdam" },
        kvkNumber: "12345678",
        vatId: "NL123456789B01",
        iban: "NL00BANK0123456789"
      }),
      "utf8"
    );

    const quotePath = path.join(workdir, "quote-input.json");
    fs.writeFileSync(
      quotePath,
      JSON.stringify({
        customer: { name: "Klant BV" },
        items: [
          { description: "Schilderwerk woonkamer", quantity: 8, unitPriceExcl: 50, vatRate: 21 },
          { description: "Materiaal", quantity: 1, unitPriceExcl: 100, vatRate: 21 }
        ],
        date: "2025-05-22"
      }),
      "utf8"
    );

    // Use SQLite store persisted to temp DB to share state across commands.
    const dbPath = path.join(workdir, "test.db");
    process.env.UF_DB_PATH = dbPath;

    // Mock PDF generation to avoid heavy I/O; return a small buffer.
    const pdfSpy = vi.spyOn(pdfQuote, "generateQuotePdf").mockResolvedValue(Buffer.from("pdf"));

    await runCli(["settings", settingsPath], { baseDir: workdir });
    await runCli(["quote", quotePath], { baseDir: workdir });

    const outDir = path.join(workdir, "out");
    const files = fs.readdirSync(outDir);
    expect(files.some((f) => f.endsWith(".pdf"))).toBe(true);
    expect(pdfSpy).toHaveBeenCalled();
    pdfSpy.mockRestore();
  });

  it("fails fast on invalid quote input JSON", async () => {
    workdir = tempDir();
    const settingsPath = path.join(workdir, "settings.json");
    fs.writeFileSync(
      settingsPath,
      JSON.stringify({
        name: "Studio Oranje",
        address: { street: "Damrak 1", postalCode: "1012LG", city: "Amsterdam" },
        kvkNumber: "12345678",
        vatId: "NL123456789B01",
        iban: "NL00BANK0123456789"
      }),
      "utf8"
    );
    await runCli(["settings", settingsPath], { baseDir: workdir });

    const badQuotePath = path.join(workdir, "bad-quote.json");
    fs.writeFileSync(
      badQuotePath,
      JSON.stringify({
        customer: { name: "Klant BV" },
        items: [] // invalid: empty array
      }),
      "utf8"
    );

    await runCli(["quote", badQuotePath], { baseDir: workdir });
    expect(process.exitCode).toBe(1);
    const outDir = path.join(workdir, "out");
    expect(fs.existsSync(outDir)).toBe(false);
  });

  it("fails fast on invalid invoice input JSON", async () => {
    workdir = tempDir();
    const settingsPath = path.join(workdir, "settings.json");
    fs.writeFileSync(
      settingsPath,
      JSON.stringify({
        name: "Studio Oranje",
        address: { street: "Damrak 1", postalCode: "1012LG", city: "Amsterdam" },
        kvkNumber: "12345678",
        vatId: "NL123456789B01",
        iban: "NL00BANK0123456789"
      }),
      "utf8"
    );
    await runCli(["settings", settingsPath], { baseDir: workdir });

    const badInvoicePath = path.join(workdir, "bad-invoice.json");
    fs.writeFileSync(
      badInvoicePath,
      JSON.stringify({
        customer: { name: "" }, // invalid: empty name
        items: [{ description: "Werk", quantity: 1, unitPriceExcl: 50, vatRate: 21 }]
      }),
      "utf8"
    );

    await runCli(["invoice", badInvoicePath], { baseDir: workdir });
    expect(process.exitCode).toBe(1);
    const outDir = path.join(workdir, "out");
    expect(fs.existsSync(outDir)).toBe(false);
  });

  it("runs cleanup command and deletes old records in SQLite", async () => {
    workdir = tempDir();
    const dbPath = path.join(workdir, "cleanup.db");
    process.env.UF_DB_PATH = dbPath;

    const store = createSqliteStore(dbPath);
    const totals = computeTotals([{ description: "Werk", quantity: 1, unitPriceExcl: 100, vatRate: 21 }]);
    store.saveQuote({
      id: "old-quote",
      documentType: "quote",
      date: "2020-01-01",
      supplier: {
        name: "Studio Oranje",
        address: { street: "Damrak 1", postalCode: "1012LG", city: "Amsterdam" },
        kvkNumber: "12345678",
        vatId: "NL123456789B01",
        iban: "NL00BANK0123456789"
      },
      customer: { name: "Klant BV" },
      items: [{ description: "Werk", quantity: 1, unitPriceExcl: 100, vatRate: 21 }],
      totals,
      currency: "EUR",
      language: "nl",
      status: "sent",
      createdAt: "2020-01-01T00:00:00Z"
    });
    store.saveInvoice({
      id: "old-invoice",
      documentType: "invoice",
      invoiceNumber: "2024-0001",
      invoiceDate: "2020-01-01",
      supplier: {
        name: "Studio Oranje",
        address: { street: "Damrak 1", postalCode: "1012LG", city: "Amsterdam" },
        kvkNumber: "12345678",
        vatId: "NL123456789B01",
        iban: "NL00BANK0123456789"
      },
      customer: { name: "Klant BV" },
      items: [{ description: "Werk", quantity: 1, unitPriceExcl: 100, vatRate: 21 }],
      totals,
      currency: "EUR",
      language: "nl",
      status: "sent",
      createdAt: "2020-01-01T00:00:00Z"
    });
    store.close();

    await runCli(["cleanup", "1"], { baseDir: workdir });

    const reopened = createSqliteStore(dbPath);
    expect(reopened.listQuotes()).toHaveLength(0);
    expect(reopened.listInvoices()).toHaveLength(0);
    reopened.close();
  });
});
