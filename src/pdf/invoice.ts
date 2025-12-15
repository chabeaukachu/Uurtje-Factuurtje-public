import {
  formatDate,
  supplierBlock,
  customerBlock,
  lineItemsTable,
  totalsTable,
  createPdfBuffer,
  buildStyles,
  footerDisclaimer
} from "./shared";
import type { Invoice } from "../domain/models";

export async function generateInvoicePdf(invoice: Invoice): Promise<Uint8Array> {
  const content: any[] = [];
  const accentColor = invoice.supplier.accentColor;
  const styles = buildStyles(accentColor);

  // Header with supplier and metadata
  content.push({
    columns: [
      { stack: supplierBlock(invoice.supplier) },
      {
        alignment: "right",
        stack: [
          { text: "Factuur", style: "header" },
          { text: `Factuurnummer: ${invoice.invoiceNumber}` },
          { text: `Factuurdatum: ${formatDate(invoice.invoiceDate)}` },
          invoice.dueDate ? { text: `Vervaldatum: ${formatDate(invoice.dueDate)}` } : undefined,
          invoice.reference ? { text: `Referentie: ${invoice.reference}` } : undefined,
          invoice.relatedQuoteId
            ? { text: `Gebaseerd op offerte: ${invoice.relatedQuoteId}` }
            : undefined
        ].filter(Boolean)
      }
    ],
    columnGap: 20,
    margin: [0, 0, 0, 10]
  });

  // Customer block
  content.push({
    columns: [
      { width: "*", stack: [{ text: "Klant", style: "subheader" }, ...customerBlock(invoice.customer)] },
      { width: "*", text: "" }
    ],
    columnGap: 20,
    margin: [0, 0, 0, 10]
  });

  // Line items
  content.push({ text: "Specificatie", style: "subheader" });
  content.push(lineItemsTable(invoice.items, accentColor));

  // Totals
  content.push({ text: "Totalen", style: "subheader" });
  content.push(totalsTable(invoice.totals, accentColor));

  // Notes / legal
  const notes: any[] = [];
  if (invoice.notes) {
    notes.push({ text: invoice.notes, margin: [0, 5, 0, 0] });
  }
  if (invoice.legalNotes && invoice.legalNotes.length > 0) {
    for (const ln of invoice.legalNotes) {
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
    footer: footerDisclaimer(invoice.supplier.footerNote)
  };

  return createPdfBuffer(docDefinition);
}
