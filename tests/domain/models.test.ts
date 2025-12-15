import { describe, it, expect } from "vitest";
import {
  Address,
  CompanySettings,
  Customer,
  Invoice,
  InvoiceStatus,
  LineItem,
  Money,
  PaymentTerms,
  Quote,
  QuoteStatus,
  Totals,
  VATRate
} from "../../src/domain/models";

describe("domain models", () => {
  it("allows constructing a quote shape", () => {
    const vatRate: VATRate = 21;
    const address: Address = {
      street: "Damrak 1",
      postalCode: "1012LG",
      city: "Amsterdam",
      country: "NL"
    };
    const supplier: CompanySettings = {
      id: "supplier-1",
      name: "Studio Oranje",
      address,
      kvkNumber: "12345678",
      vatId: "NL123456789B01",
      iban: "NL00BANK0123456789",
      email: "info@studio-oranje.nl",
      defaultVatRate: vatRate,
      defaultCurrency: "EUR",
      defaultLanguage: "nl"
    };
    const customer: Customer = {
      id: "customer-1",
      name: "Klant BV",
      address: {
        street: "Lange Straat 5",
        postalCode: "2000AA",
        city: "Haarlem"
      },
      email: "facturatie@klant.nl",
      referenceCode: "KLANT-42"
    };
    const lineItem: LineItem = {
      description: "Schilderwerk woonkamer",
      quantity: 8,
      unitPriceExcl: 50 as Money,
      vatRate,
      servicePeriod: { from: "2025-05-20", to: "2025-05-21" }
    };
    const totals: Totals = {
      subtotalExcl: 400,
      totalVat: 84,
      totalIncl: 484,
      vatBreakdown: [{ rate: vatRate, base: 400, vat: 84 }]
    };
    const quote: Quote = {
      id: "quote-1",
      documentType: "quote",
      date: "2025-05-22",
      expiryDate: "2025-06-21",
      supplier,
      customer,
      items: [lineItem],
      totals,
      currency: "EUR",
      language: "nl",
      reference: "Project X",
      legalNotes: ["Dit is geen fiscale factuur."],
      status: "draft" as QuoteStatus,
      createdAt: "2025-05-22T10:00:00Z"
    };
    expect(quote.documentType).toBe("quote");
    expect(quote.items[0].vatRate).toBe(21);
  });

  it("allows constructing an invoice shape", () => {
    const paymentTerms: PaymentTerms = { days: 14, notes: "Betaling binnen 14 dagen" };
    const invoice: Invoice = {
      id: "invoice-1",
      invoiceNumber: "2025-0001",
      documentType: "invoice",
      invoiceDate: "2025-05-22",
      dueDate: "2025-06-05",
      supplier: {
        name: "Studio Oranje",
        address: {
          street: "Damrak 1",
          postalCode: "1012LG",
          city: "Amsterdam"
        },
        kvkNumber: "12345678",
        vatId: "NL123456789B01",
        iban: "NL00BANK0123456789"
      },
      customer: {
        name: "Klant BV"
      },
      items: [
        {
          description: "Dienstverlening",
          quantity: 4,
          unitPriceExcl: 75,
          vatRate: 21
        }
      ],
      totals: {
        subtotalExcl: 300,
        totalVat: 63,
        totalIncl: 363,
        vatBreakdown: [{ rate: 21 as VATRate, base: 300, vat: 63 }]
      },
      currency: "EUR",
      language: "nl",
      reference: "Offerte Q-1",
      paymentTerms,
      notes: "Bedankt voor de opdracht.",
      legalNotes: ["Betaling binnen 14 dagen."],
      status: "sent" as InvoiceStatus,
      serviceDate: "2025-05-21",
      createdAt: "2025-05-22T10:05:00Z"
    };
    expect(invoice.documentType).toBe("invoice");
    expect(invoice.invoiceNumber).toMatch(/^2025-\d{4}$/);
  });
});
