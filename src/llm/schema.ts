import { z } from "zod";

const VATRateSchema = z.union([z.literal(0), z.literal(9), z.literal(21)]);

const DraftLineItemSchema = z.object({
  description: z.string().min(1),
  quantity: z.number(),
  unitPriceExcl: z.number(),
  vatRate: VATRateSchema,
  serviceDate: z.string().optional(),
  servicePeriod: z
    .object({
      from: z.string(),
      to: z.string()
    })
    .optional()
});

const DraftBaseSchema = z.object({
  documentType: z.union([z.literal("quote"), z.literal("invoice")]),
  rawInput: z.string().min(1),
  missingFields: z.array(z.string()),
  clarificationQuestions: z.array(z.string()).optional(),
  language: z.union([z.literal("nl"), z.literal("en")]).optional(),
  confidence: z.union([z.literal("low"), z.literal("medium"), z.literal("high")]).optional(),
  reference: z.string().optional(),
  notes: z.string().optional()
});

export const DraftQuoteFromLLMSchema = DraftBaseSchema.extend({
  documentType: z.literal("quote"),
  customerName: z.string().min(1),
  customerEmail: z.string().email().optional(),
  customerAddress: z
    .object({
      street: z.string().optional(),
      postalCode: z.string().optional(),
      city: z.string().optional(),
      country: z.string().optional()
    })
    .optional(),
  description: z.string().optional(),
  items: z.array(DraftLineItemSchema).min(1),
  date: z.string().optional(),
  expiryDate: z.string().optional(),
  currency: z.literal("EUR").optional(),
  language: z.union([z.literal("nl"), z.literal("en")]).optional()
}).strict();

export const DraftInvoiceFromLLMSchema = DraftBaseSchema.extend({
  documentType: z.literal("invoice"),
  customerName: z.string().min(1),
  customerEmail: z.string().email().optional(),
  customerAddress: z
    .object({
      street: z.string().optional(),
      postalCode: z.string().optional(),
      city: z.string().optional(),
      country: z.string().optional()
    })
    .optional(),
  description: z.string().optional(),
  items: z.array(DraftLineItemSchema).min(1),
  invoiceDate: z.string().optional(),
  dueDate: z.string().optional(),
  relatedQuoteId: z.string().optional(),
  paymentTermsNotes: z.string().optional(),
  currency: z.literal("EUR").optional(),
  language: z.union([z.literal("nl"), z.literal("en")]).optional()
}).strict();

export type DraftLineItem = z.infer<typeof DraftLineItemSchema>;
export type DraftBase = z.infer<typeof DraftBaseSchema>;
export type DraftQuoteFromLLM = z.infer<typeof DraftQuoteFromLLMSchema>;
export type DraftInvoiceFromLLM = z.infer<typeof DraftInvoiceFromLLMSchema>;

export function parseDraftQuote(json: unknown): DraftQuoteFromLLM {
  const result = DraftQuoteFromLLMSchema.safeParse(json);
  if (!result.success) {
    throw new Error("Invalid draft quote payload");
  }
  return result.data;
}

export function parseDraftInvoice(json: unknown): DraftInvoiceFromLLM {
  const result = DraftInvoiceFromLLMSchema.safeParse(json);
  if (!result.success) {
    throw new Error("Invalid draft invoice payload");
  }
  return result.data;
}
