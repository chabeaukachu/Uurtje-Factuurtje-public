export type VATRate = 0 | 9 | 21;

// Monetary amounts are represented as numbers in EUR.
export type Money = number;

export interface Address {
  street: string;
  postalCode: string;
  city: string;
  country?: string; // Assume NL when omitted.
}

export interface PaymentTerms {
  days?: number; // e.g., 14 or 30
  dueDateOverride?: string; // ISO date
  notes?: string;
}

export interface CompanySettings {
  id?: string;
  tenantId?: string;
  name: string;
  address: Address;
  kvkNumber: string;
  vatId: string;
  iban: string;
  email?: string;
  phone?: string;
  logoUrl?: string;
  accentColor?: string;
  footerNote?: string;
  defaultVatRate?: VATRate;
  defaultPaymentTerms?: PaymentTerms;
  defaultCurrency?: "EUR";
  defaultLanguage?: "nl" | "en";
}

export interface Customer {
  id?: string;
  name: string;
  address?: Address;
  email?: string;
  phone?: string;
  referenceCode?: string;
}

export interface LineItem {
  description: string;
  quantity: number;
  unitPriceExcl: Money;
  vatRate: VATRate;
  notes?: string;
  serviceDate?: string; // ISO date
  servicePeriod?:
    | {
        from: string; // ISO date
        to: string; // ISO date
      }
    | undefined;
}

export type VatBreakdown = {
  rate: VATRate;
  base: Money;
  vat: Money;
}[];

export interface Totals {
  subtotalExcl: Money;
  totalVat: Money;
  totalIncl: Money;
  vatBreakdown: VatBreakdown;
}

export type DocumentType = "quote" | "invoice";

export type QuoteStatus = "draft" | "sent" | "accepted" | "rejected";

export type InvoiceStatus = "draft" | "sent" | "paid" | "cancelled";

export interface Quote {
  id: string;
  tenantId?: string;
  quoteNumber?: string;
  documentType: "quote";
  date: string; // ISO date
  expiryDate?: string; // ISO date
  supplier: CompanySettings;
  customer: Customer;
  items: LineItem[];
  totals: Totals;
  currency: "EUR";
  language: "nl" | "en";
  reference?: string;
  notes?: string;
  legalNotes?: string[];
  status: QuoteStatus;
  createdAt: string; // ISO datetime
  updatedAt?: string; // ISO datetime
}

export interface Invoice {
  id: string;
  tenantId?: string;
  invoiceNumber: string; // e.g., "2025-0001"
  documentType: "invoice";
  invoiceDate: string; // ISO date
  dueDate?: string; // ISO date
  supplier: CompanySettings;
  customer: Customer;
  items: LineItem[];
  totals: Totals;
  currency: "EUR";
  language: "nl" | "en";
  reference?: string;
  relatedQuoteId?: string;
  paymentTerms?: PaymentTerms;
  notes?: string;
  legalNotes?: string[];
  status: InvoiceStatus;
  serviceDate?: string; // ISO date
  servicePeriod?:
    | {
        from: string;
        to: string;
      }
    | undefined;
  createdAt: string; // ISO datetime
  updatedAt?: string; // ISO datetime
}
