import Database from "better-sqlite3";
import { formatInvoiceNumber } from "../domain/calculations";
import type { CompanySettings, Invoice, Quote } from "../domain/models";

type SettingsRow = { data: string };
type SeqRow = { last_seq: number };

export interface SqliteStore {
  getCompanySettings(): CompanySettings | undefined;
  setCompanySettings(settings: CompanySettings): void;
  nextInvoiceNumber(year: number): string;
  saveQuote(quote: Quote): void;
  saveInvoice(invoice: Invoice): void;
  listQuotes(): Quote[];
  listInvoices(): Invoice[];
  deleteQuotesOlderThan(days: number, tenantId?: string): number;
  deleteInvoicesOlderThan(days: number, tenantId?: string): number;
  close(): void;
}

type Migration = { toVersion: number; up: (db: Database.Database) => void };

function getCurrentVersion(db: Database.Database): number {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_meta (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      version INTEGER NOT NULL
    );
  `);
  const row = db.prepare("SELECT version FROM schema_meta WHERE id = 1").get() as { version: number } | undefined;
  if (!row) {
    db.prepare("INSERT INTO schema_meta (id, version) VALUES (1, 0)").run();
    return 0;
  }
  return row.version ?? 0;
}

function setCurrentVersion(db: Database.Database, version: number): void {
  db.prepare("INSERT INTO schema_meta (id, version) VALUES (1, @version) ON CONFLICT(id) DO UPDATE SET version = excluded.version").run({ version });
}

function hasColumn(db: Database.Database, table: string, column: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return rows.some((r) => r.name === column);
}

const migrations: Migration[] = [
  {
    toVersion: 1,
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS company_settings (
          key TEXT PRIMARY KEY,
          data TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS invoice_sequences (
          year INTEGER PRIMARY KEY,
          last_seq INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS quotes (
          id TEXT PRIMARY KEY,
          data TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS invoices (
          id TEXT PRIMARY KEY,
          data TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
      `);
    }
  },
  {
    toVersion: 2,
    up: (db) => {
      const columnsToAdd: Array<{ table: string; column: string; type: string }> = [
        { table: "company_settings", column: "tenant_id", type: "TEXT" },
        { table: "quotes", column: "tenant_id", type: "TEXT" },
        { table: "invoices", column: "tenant_id", type: "TEXT" }
      ];
      for (const col of columnsToAdd) {
        if (!hasColumn(db, col.table, col.column)) {
          db.exec(`ALTER TABLE ${col.table} ADD COLUMN ${col.column} ${col.type}`);
        }
      }
    }
  }
];

function runMigrations(db: Database.Database): void {
  const current = getCurrentVersion(db);
  let version = current;
  for (const migration of migrations) {
    if (version < migration.toVersion) {
      const tx = db.transaction((m: Migration) => {
        m.up(db);
        setCurrentVersion(db, m.toVersion);
      });
      tx(migration);
      version = migration.toVersion;
    }
  }
}

export function createSqliteStore(dbPath: string): SqliteStore {
  const db = new Database(dbPath);
  runMigrations(db);

  const stmtGetSettings = db.prepare("SELECT data FROM company_settings WHERE key = 'default'");
  const stmtUpsertSettings = db.prepare(
    "INSERT INTO company_settings (key, data, tenant_id) VALUES ('default', @data, @tenantId) ON CONFLICT(key) DO UPDATE SET data = excluded.data, tenant_id = excluded.tenant_id"
  );

  const stmtGetSeq = db.prepare("SELECT last_seq FROM invoice_sequences WHERE year = @year");
  const stmtUpsertSeq = db.prepare(
    "INSERT INTO invoice_sequences (year, last_seq) VALUES (@year, @seq) ON CONFLICT(year) DO UPDATE SET last_seq = excluded.last_seq"
  );

  const stmtInsertQuote = db.prepare(
    "INSERT OR REPLACE INTO quotes (id, data, created_at, tenant_id) VALUES (@id, @data, @created_at, @tenantId)"
  );
  const stmtSelectQuotes = db.prepare("SELECT data FROM quotes ORDER BY created_at DESC");

  const stmtInsertInvoice = db.prepare(
    "INSERT OR REPLACE INTO invoices (id, data, created_at, tenant_id) VALUES (@id, @data, @created_at, @tenantId)"
  );
  const stmtSelectInvoices = db.prepare("SELECT data FROM invoices ORDER BY created_at DESC");

  return {
    getCompanySettings() {
      const row = stmtGetSettings.get() as SettingsRow | undefined;
      if (!row) return undefined;
      return JSON.parse(row.data) as CompanySettings;
    },
    setCompanySettings(settings: CompanySettings) {
      stmtUpsertSettings.run({ data: JSON.stringify(settings), tenantId: settings.tenantId ?? null });
    },
    nextInvoiceNumber(year: number) {
      const row = stmtGetSeq.get({ year }) as SeqRow | undefined;
      const nextSeq = row ? row.last_seq + 1 : 1;
      stmtUpsertSeq.run({ year, seq: nextSeq });
      return formatInvoiceNumber({ year, sequence: nextSeq });
    },
    saveQuote(quote: Quote) {
      stmtInsertQuote.run({
        id: quote.id,
        data: JSON.stringify(quote),
        created_at: quote.createdAt ?? new Date().toISOString(),
        tenantId: quote.tenantId ?? null
      });
    },
    saveInvoice(invoice: Invoice) {
      stmtInsertInvoice.run({
        id: invoice.id,
        data: JSON.stringify(invoice),
        created_at: invoice.createdAt ?? new Date().toISOString(),
        tenantId: invoice.tenantId ?? null
      });
    },
    listQuotes() {
      const rows = stmtSelectQuotes.all() as { data: string }[];
      return rows.map((r) => JSON.parse(r.data) as Quote);
    },
    listInvoices() {
      const rows = stmtSelectInvoices.all() as { data: string }[];
      return rows.map((r) => JSON.parse(r.data) as Invoice);
    },
    deleteQuotesOlderThan(days: number, tenantId?: string) {
      const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
      const stmt =
        tenantId && tenantId.trim().length > 0
          ? db.prepare("DELETE FROM quotes WHERE created_at < @cutoff AND tenant_id = @tenantId")
          : db.prepare("DELETE FROM quotes WHERE created_at < @cutoff");
      const result = stmt.run({ cutoff, tenantId });
      return result.changes ?? 0;
    },
    deleteInvoicesOlderThan(days: number, tenantId?: string) {
      const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
      const stmt =
        tenantId && tenantId.trim().length > 0
          ? db.prepare("DELETE FROM invoices WHERE created_at < @cutoff AND tenant_id = @tenantId")
          : db.prepare("DELETE FROM invoices WHERE created_at < @cutoff");
      const result = stmt.run({ cutoff, tenantId });
      return result.changes ?? 0;
    },
    close() {
      db.close();
    }
  };
}
