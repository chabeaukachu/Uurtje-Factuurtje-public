import fs from "node:fs";
import path from "node:path";
import type { CompanySettings, Invoice, Quote } from "../domain/models";
import { createSqliteStore } from "./sqlite";

export interface AppStore {
  getCompanySettings(): CompanySettings | undefined;
  setCompanySettings(settings: CompanySettings): void;
  nextInvoiceNumber(year: number): string;
  saveQuote?(quote: Quote): void;
  saveInvoice?(invoice: Invoice): void;
  listQuotes?(): Quote[];
  listInvoices?(): Invoice[];
  deleteQuotesOlderThan?(days: number, tenantId?: string): number;
  deleteInvoicesOlderThan?(days: number, tenantId?: string): number;
  close?(): void;
}

export function createStoreFromEnv(): AppStore {
  const envPath = process.env.UF_DB_PATH;
  if (envPath && envPath.trim().length > 0) {
    return createSqliteStore(envPath);
  }

  const defaultDbPath = path.resolve(process.cwd(), "data", "factuur.db");
  fs.mkdirSync(path.dirname(defaultDbPath), { recursive: true });
  // Set for downstream consumers/logging consistency.
  process.env.UF_DB_PATH = defaultDbPath;
  return createSqliteStore(defaultDbPath);
}
