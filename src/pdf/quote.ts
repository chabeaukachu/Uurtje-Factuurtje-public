import {
  formatDate,
  formatMoney,
  supplierBlock,
  customerBlock,
  lineItemsTable,
  totalsTable,
  createPdfBuffer,
  buildStyles,
  footerDisclaimer
} from "./shared";
import type { Quote } from "../domain/models";

export async function generateQuotePdf(quote: Quote): Promise<Uint8Array> {
  const content: any[] = [];
  const accentColor = quote.supplier.accentColor;
  const styles = buildStyles(accentColor);

  // Header with supplier and metadata
  content.push({
    columns: [
      { stack: supplierBlock(quote.supplier) },
      {
        alignment: "right",
        stack: [
          { text: "Offerte", style: "header" },
          quote.quoteNumber ? { text: `Offertenummer: ${quote.quoteNumber}` } : undefined,
          { text: `Datum: ${formatDate(quote.date)}` },
          quote.expiryDate ? { text: `Geldig tot: ${formatDate(quote.expiryDate)}` } : undefined,
          quote.reference ? { text: `Referentie: ${quote.reference}` } : undefined
        ].filter(Boolean)
      }
    ],
    columnGap: 20,
    margin: [0, 0, 0, 10]
  });

  // Customer block
  content.push({
    columns: [
      { width: "*", stack: [{ text: "Klant", style: "subheader" }, ...customerBlock(quote.customer)] },
      { width: "*", text: "" }
    ],
    columnGap: 20,
    margin: [0, 0, 0, 10]
  });

  // Line items
  content.push({ text: "Specificatie", style: "subheader" });
  content.push(lineItemsTable(quote.items, accentColor));

  // Totals
  content.push({ text: "Totalen", style: "subheader" });
  content.push(totalsTable(quote.totals, accentColor));

  // Notes / legal
  const notes: any[] = [];
  if (quote.notes) {
    notes.push({ text: quote.notes, margin: [0, 5, 0, 0] });
  }
  if (quote.legalNotes && quote.legalNotes.length > 0) {
    for (const ln of quote.legalNotes) {
      notes.push({ text: ln, style: "small" });
    }
  }
  if (notes.length > 0) {
    content.push({ text: "Notities", style: "subheader" });
    content.push(notes);
  }

  const docDefinition = {
    content,
    ...styles,
    footer: footerDisclaimer(quote.supplier.footerNote)
  };

  return createPdfBuffer(docDefinition);
}
