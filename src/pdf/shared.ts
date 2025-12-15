import PdfPrinter from "pdfmake";
import * as pdfFonts from "pdfmake/build/vfs_fonts";
import { computeLineTotalIncl } from "../domain/calculations";
import type { CompanySettings, Customer, LineItem, Totals } from "../domain/models";

const pdfFontsAny = pdfFonts as any;
let vfs =
  pdfFontsAny.pdfMake?.vfs ||
  pdfFontsAny.default?.pdfMake?.vfs ||
  pdfFontsAny.default?.vfs ||
  pdfFontsAny.vfs;

if (!vfs && pdfFontsAny["Roboto-Regular.ttf"]) {
  vfs = pdfFontsAny as Record<string, string>;
}

if (!vfs) {
  throw new Error("pdfmake vfs fonts not found");
}

const fonts = {
  Roboto: {
    normal: Buffer.from(vfs["Roboto-Regular.ttf"], "base64"),
    bold: Buffer.from(vfs["Roboto-Medium.ttf"], "base64"),
    italics: Buffer.from(vfs["Roboto-Italic.ttf"], "base64"),
    bolditalics: Buffer.from(vfs["Roboto-MediumItalic.ttf"], "base64")
  }
};

const printer = new PdfPrinter(fonts);

export function formatMoney(amount: number): string {
  const fixed = amount.toFixed(2);
  const [intPart, frac] = fixed.split(".");
  const intWithSep = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `€ ${intWithSep},${frac}`;
}

export function formatDate(iso: string): string {
  const parts = iso.split("-");
  if (parts.length === 3) {
    const [y, m, d] = parts;
    return `${d}-${m}-${y}`;
  }
  return iso;
}

export function supplierBlock(supplier: CompanySettings): any[] {
  const lines = [
    { text: supplier.name, bold: true },
    supplier.address?.street,
    supplier.address?.postalCode && supplier.address?.city
      ? `${supplier.address.postalCode} ${supplier.address.city}`
      : supplier.address?.postalCode ?? supplier.address?.city,
    supplier.address?.country,
    supplier.email ? `E: ${supplier.email}` : undefined,
    supplier.phone ? `T: ${supplier.phone}` : undefined,
    supplier.kvkNumber ? `KVK: ${supplier.kvkNumber}` : undefined,
    supplier.vatId ? `BTW-id: ${supplier.vatId}` : undefined,
    supplier.iban ? `IBAN: ${supplier.iban}` : undefined,
    supplier.logoUrl ? `Logo: ${supplier.logoUrl}` : undefined
  ].filter(Boolean);

  return lines.map((l) => ({ text: l as string, margin: [0, 0, 0, 1] }));
}

export function customerBlock(customer: Customer): any[] {
  const lines = [
    { text: customer.name, bold: true },
    customer.address?.street,
    customer.address?.postalCode && customer.address?.city
      ? `${customer.address.postalCode} ${customer.address.city}`
      : customer.address?.postalCode ?? customer.address?.city,
    customer.address?.country,
    customer.email ? `E: ${customer.email}` : undefined,
    customer.phone ? `T: ${customer.phone}` : undefined
  ].filter(Boolean);

  return lines.map((l) => ({ text: l as string, margin: [0, 0, 0, 1] }));
}

export function lineItemsTable(items: LineItem[], accentColor?: string): any {
  const body = [
    [
      { text: "Omschrijving", style: "tableHeader" },
      { text: "Aantal", style: "tableHeader" },
      { text: "Prijs ex", style: "tableHeader" },
      { text: "Btw", style: "tableHeader" },
      { text: "Totaal incl", style: "tableHeader" }
    ]
  ];

  for (const item of items) {
    const totalIncl = computeLineTotalIncl(item);
    body.push([
      item.description,
      item.quantity,
      formatMoney(item.unitPriceExcl),
      `${item.vatRate}%`,
      formatMoney(totalIncl)
    ]);
  }

  return {
    table: {
      widths: ["*", 50, 70, 40, 70],
      body
    },
    layout: "lightHorizontalLines"
  };
}

export function totalsTable(totals: Totals, accentColor?: string): any {
  const vatRows = totals.vatBreakdown.map((b) => [
    { text: `Btw ${b.rate}%`, alignment: "right", ...(accentColor ? { color: accentColor } : {}) },
    { text: formatMoney(b.vat), alignment: "right" }
  ]);

  const body = [
    [
      { text: "Subtotaal (excl. btw)", alignment: "right" },
      { text: formatMoney(totals.subtotalExcl), alignment: "right" }
    ],
    ...vatRows,
    [
      { text: "Totaal (incl. btw)", alignment: "right", bold: true, ...(accentColor ? { color: accentColor } : {}) },
      { text: formatMoney(totals.totalIncl), alignment: "right", bold: true }
    ]
  ];

  return {
    table: {
      widths: ["*", 100],
      body
    },
    layout: "noBorders",
    alignment: "right"
  };
}

export function createPdfBuffer(docDefinition: any): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const pdfDoc = printer.createPdfKitDocument(docDefinition);
    const chunks: Uint8Array[] = [];
    pdfDoc.on("data", (chunk: Uint8Array) => chunks.push(chunk));
    pdfDoc.on("end", () => {
      resolve(Buffer.concat(chunks));
    });
    pdfDoc.on("error", (err: Error) => reject(err));
    pdfDoc.end();
  });
}

export function buildStyles(accentColor?: string) {
  const tableHeader = accentColor ? { bold: true, color: accentColor } : { bold: true };
  const header = accentColor ? { fontSize: 14, bold: true, color: accentColor } : { fontSize: 14, bold: true };
  const subheader = { fontSize: 12, bold: true, margin: [0, 10, 0, 4] };
  return {
    defaultStyle: { font: "Roboto", fontSize: 10 },
    styles: {
      header,
      subheader,
      tableHeader,
      small: { fontSize: 9 }
    }
  };
}

export const defaultStyles = buildStyles();
export const defaultFooterText =
  "Generated with AI Factuur-Assistent; sender remains responsible for accuracy and legal archiving.";

export function footerDisclaimer(footerNote?: string): any {
  return {
    text: footerNote || defaultFooterText,
    style: "small",
    alignment: "center",
    margin: [40, 0, 40, 0]
  };
}
