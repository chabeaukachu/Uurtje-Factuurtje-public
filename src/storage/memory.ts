import type { CompanySettings } from "../domain/models";
import { formatInvoiceNumber } from "../domain/calculations";

export interface InMemoryStore {
  getCompanySettings(): CompanySettings | undefined;
  setCompanySettings(settings: CompanySettings): void;
  nextInvoiceNumber(year: number): string;
}

export function createInMemoryStore(): InMemoryStore {
  let companySettings: CompanySettings | undefined;
  const invoiceSequences: Record<number, number> = {};

  return {
    getCompanySettings() {
      return companySettings;
    },
    setCompanySettings(settings: CompanySettings) {
      companySettings = settings;
    },
    nextInvoiceNumber(year: number) {
      const current = invoiceSequences[year] ?? 0;
      const nextSeq = current + 1;
      invoiceSequences[year] = nextSeq;
      return formatInvoiceNumber({ year, sequence: nextSeq });
    }
  };
}
