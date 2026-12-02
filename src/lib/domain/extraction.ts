import { z } from "zod";

/**
 * Common structured format every input (paste, screenshot, voice) is converted into.
 * Snake_case mirrors the JSON contract shared with the LLM provider.
 */

export const EXTRACTION_SOURCES = ["paste", "whatsapp_screenshot", "voice", "receipt"] as const;
export const zExtractionSource = z.enum(EXTRACTION_SOURCES);
export type ExtractionSource = z.infer<typeof zExtractionSource>;

export const zMatchStatus = z.enum(["matched", "suggested", "unmatched"]);
export type MatchStatus = z.infer<typeof zMatchStatus>;

export const zMatchCandidate = z.object({ product_id: z.string(), name: z.string(), score: z.number() });

export const zExtractedOrderItem = z.object({
  product_name: z.string().trim().min(1).max(120),
  quantity: z.number().int().min(1).max(10000).nullable(),
  /** Unit price in RM as stated in the message (not sen). */
  unit_price: z.number().min(0).max(100000).nullable(),
  matched_product_id: z.string().nullable().default(null),
  confidence: z.number().min(0).max(1),
  match_status: zMatchStatus.optional(),
  match_score: z.number().min(0).max(1).optional(),
  candidates: z.array(zMatchCandidate).optional(),
  quantity_assumed: z.boolean().optional(),
});
export type ExtractedOrderItem = z.infer<typeof zExtractedOrderItem>;

export const zOrderExtraction = z.object({
  type: z.enum(["customer_order", "unknown"]),
  customer: z.object({
    name: z.string().trim().max(120).nullable(),
    phone: z.string().trim().max(40).nullable(),
    address: z.string().trim().max(400).nullable(),
  }),
  items: z.array(zExtractedOrderItem).max(50),
  delivery_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  notes: z.string().max(1000),
  source: zExtractionSource,
  overall_confidence: z.number().min(0).max(1),
  missing_fields: z.array(z.string()).default([]),
  warnings: z.array(z.string()).default([]),
});
export type OrderExtraction = z.infer<typeof zOrderExtraction>;

/** Shape requested from the LLM (no product ids — matching is always done by application code). */
export const zLlmOrderExtraction = z.object({
  type: z.enum(["customer_order", "unknown"]),
  customer: z.object({
    name: z.string().nullable(),
    phone: z.string().nullable(),
    address: z.string().nullable(),
  }),
  items: z
    .array(
      z.object({
        product_name: z.string().min(1).max(120),
        quantity: z.number().int().min(1).max(10000).nullable(),
        unit_price: z.number().min(0).max(100000).nullable(),
        confidence: z.number().min(0).max(1),
      }),
    )
    .max(50),
  delivery_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  notes: z.string().max(1000),
  overall_confidence: z.number().min(0).max(1),
});
export type LlmOrderExtraction = z.infer<typeof zLlmOrderExtraction>;

export const zReceiptItem = z.object({
  name: z.string().trim().min(1).max(120),
  quantity: z.number().min(0).max(100000),
  /** RM */
  unit_price: z.number().min(0).max(1000000).nullable(),
  /** RM */
  line_total: z.number().min(0).max(1000000).nullable(),
  matched_product_id: z.string().nullable().default(null),
  match_score: z.number().min(0).max(1).optional(),
  match_status: zMatchStatus.optional(),
});
export type ReceiptItem = z.infer<typeof zReceiptItem>;

export const zReceiptExtraction = z.object({
  type: z.literal("supplier_receipt"),
  supplier_name: z.string().trim().max(120).nullable(),
  receipt_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  items: z.array(zReceiptItem).max(100),
  /** RM */
  total_amount: z.number().min(0).max(10000000).nullable(),
  overall_confidence: z.number().min(0).max(1),
  missing_fields: z.array(z.string()).default([]),
  warnings: z.array(z.string()).default([]),
});
export type ReceiptExtraction = z.infer<typeof zReceiptExtraction>;

export const zLlmReceiptExtraction = zReceiptExtraction.omit({ missing_fields: true, warnings: true }).extend({
  items: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        quantity: z.number().min(0).max(100000),
        unit_price: z.number().min(0).nullable(),
        line_total: z.number().min(0).nullable(),
      }),
    )
    .max(100),
});

/** Which engine produced an extraction; shown to the user. */
export interface EngineInfo {
  engine: "llm" | "rules";
  model: string | null;
  /** Why rules were used (e.g. "No AI provider configured"). */
  fallbackReason: string | null;
  durationMs: number;
}

export const MAX_AI_TEXT_LENGTH = 6000;
