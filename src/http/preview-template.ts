import { formatMoney, defaultFooterText } from "../pdf/shared";
import type { Customer, Invoice, LineItem, Quote, Totals } from "../domain/models";
import { computeTotals, computeLineTotalIncl } from "../domain/calculations";

function renderAddress(customer: Customer): string {
  const parts = [
    customer.address?.street,
    customer.address?.postalCode && customer.address?.city
      ? `${customer.address.postalCode} ${customer.address.city}`
      : customer.address?.postalCode ?? customer.address?.city,
    customer.address?.country
  ].filter(Boolean);
  return parts.join("<br>");
}

function renderLineItems(items: LineItem[]): string {
  return items
    .map(
      (item) =>
        `<tr><td>${item.description}</td><td>${item.quantity}</td><td>${formatMoney(
          item.unitPriceExcl
        )}</td><td>${item.vatRate}%</td><td>${formatMoney(computeLineTotalIncl(item))}</td></tr>`
    )
    .join("");
}

function renderTotals(totals: Totals): string {
  const vatRows = totals.vatBreakdown
    .map((b) => `<div class="total-row"><span>Btw ${b.rate}%</span><span>${formatMoney(b.vat)}</span></div>`)
    .join("");
  return `
    <div class="total-row"><span>Subtotaal (excl. btw)</span><span>${formatMoney(totals.subtotalExcl)}</span></div>
    ${vatRows}
    <div class="total-row total-bold"><span>Totaal (incl. btw)</span><span>${formatMoney(
      totals.totalIncl
    )}</span></div>
  `;
}

function baseStyles(accentColor?: string): string {
  const accent = accentColor || "#333";
  return `
    body { font-family: Arial, sans-serif; margin: 24px; color: #222; }
    h1 { margin: 0 0 8px 0; color: ${accent}; }
    h2 { margin: 16px 0 6px 0; color: ${accent}; }
    .block { margin-bottom: 14px; }
    .label { font-weight: bold; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { border: 1px solid #ddd; padding: 6px; font-size: 12px; }
    th { background: #f8f8f8; color: ${accent}; text-align: left; }
    .total-row { display: flex; justify-content: space-between; font-size: 12px; margin-top: 2px; }
    .total-bold { font-weight: bold; color: ${accent}; }
    footer { margin-top: 24px; font-size: 11px; text-align: center; color: #555; }
  `;
}

export function renderQuoteHtml(quote: Quote): string {
  const totals = quote.totals ?? computeTotals(quote.items);
  const footerNote = quote.supplier.footerNote ?? defaultFooterText;
  return `<!doctype html>
  <html>
    <head>
      <meta charset="utf-8" />
      <title>Offerte ${quote.quoteNumber ?? quote.id}</title>
      <style>${baseStyles(quote.supplier.accentColor)}</style>
    </head>
    <body>
      <h1>Offerte</h1>
      <div class="block">
        <div class="label">${quote.supplier.name}</div>
        <div>${quote.supplier.address?.street ?? ""}</div>
        <div>${quote.supplier.address?.postalCode ?? ""} ${quote.supplier.address?.city ?? ""}</div>
        <div>${quote.supplier.vatId ? `BTW-id: ${quote.supplier.vatId}` : ""}</div>
        <div>${quote.supplier.kvkNumber ? `KVK: ${quote.supplier.kvkNumber}` : ""}</div>
        <div>${quote.supplier.logoUrl ? `Logo: ${quote.supplier.logoUrl}` : ""}</div>
      </div>
      <div class="block">
        <div class="label">Klant</div>
        <div>${quote.customer.name}</div>
        <div>${renderAddress(quote.customer)}</div>
        <div>${quote.customer.email ?? ""}</div>
      </div>
      <div class="block">
        <div>Datum: ${quote.date}</div>
        ${quote.expiryDate ? `<div>Geldig tot: ${quote.expiryDate}</div>` : ""}
        ${quote.reference ? `<div>Referentie: ${quote.reference}</div>` : ""}
      </div>
      <div class="block">
        <div class="label">Specificatie</div>
        <table>
          <thead>
            <tr><th>Omschrijving</th><th>Aantal</th><th>Prijs ex</th><th>Btw</th><th>Totaal incl</th></tr>
          </thead>
          <tbody>${renderLineItems(quote.items)}</tbody>
        </table>
      </div>
      <div class="block">
        <div class="label">Totalen</div>
        ${renderTotals(totals)}
      </div>
      <footer>${footerNote}</footer>
    </body>
  </html>`;
}

export function renderInvoiceHtml(invoice: Invoice): string {
  const totals = invoice.totals ?? computeTotals(invoice.items);
  const footerNote = invoice.supplier.footerNote ?? defaultFooterText;
  return `<!doctype html>
  <html>
    <head>
      <meta charset="utf-8" />
      <title>Factuur ${invoice.invoiceNumber}</title>
      <style>${baseStyles(invoice.supplier.accentColor)}</style>
    </head>
    <body>
      <h1>Factuur</h1>
      <div class="block">
        <div class="label">${invoice.supplier.name}</div>
        <div>${invoice.supplier.address?.street ?? ""}</div>
        <div>${invoice.supplier.address?.postalCode ?? ""} ${invoice.supplier.address?.city ?? ""}</div>
        <div>${invoice.supplier.vatId ? `BTW-id: ${invoice.supplier.vatId}` : ""}</div>
        <div>${invoice.supplier.kvkNumber ? `KVK: ${invoice.supplier.kvkNumber}` : ""}</div>
        <div>${invoice.supplier.logoUrl ? `Logo: ${invoice.supplier.logoUrl}` : ""}</div>
      </div>
      <div class="block">
        <div class="label">Klant</div>
        <div>${invoice.customer.name}</div>
        <div>${renderAddress(invoice.customer)}</div>
        <div>${invoice.customer.email ?? ""}</div>
      </div>
      <div class="block">
        <div>Factuurnummer: ${invoice.invoiceNumber}</div>
        <div>Factuurdatum: ${invoice.invoiceDate}</div>
        ${invoice.dueDate ? `<div>Vervaldatum: ${invoice.dueDate}</div>` : ""}
        ${invoice.reference ? `<div>Referentie: ${invoice.reference}</div>` : ""}
        ${invoice.relatedQuoteId ? `<div>Gebaseerd op offerte: ${invoice.relatedQuoteId}</div>` : ""}
      </div>
      <div class="block">
        <div class="label">Specificatie</div>
        <table>
          <thead>
            <tr><th>Omschrijving</th><th>Aantal</th><th>Prijs ex</th><th>Btw</th><th>Totaal incl</th></tr>
          </thead>
          <tbody>${renderLineItems(invoice.items)}</tbody>
        </table>
      </div>
      <div class="block">
        <div class="label">Totalen</div>
        ${renderTotals(totals)}
      </div>
      <footer>${footerNote}</footer>
    </body>
  </html>`;
}
