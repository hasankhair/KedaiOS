import { z } from "zod";
import type { Ctx, Database } from "@/lib/domain/schemas";
import { logActivity } from "./transaction";

export const zBusinessProfileInput = z.object({
  name: z.string().trim().min(1, "Business name is required").max(120),
  ownerName: z.string().trim().max(120),
  phone: z.string().trim().max(40),
  email: z.union([z.literal(""), z.email("Invalid email")]),
  address: z.string().trim().max(400),
  registrationNo: z.string().trim().max(60),
  logoDataUrl: z.string().max(400_000, "Logo is too large").nullable(),
});
export type BusinessProfileInput = z.infer<typeof zBusinessProfileInput>;

export const zInvoiceSettingsInput = z
  .object({
    invoicePrefix: z.string().trim().min(1).max(10).regex(/^[A-Za-z0-9-]+$/, "Letters, numbers and dashes only"),
    orderPrefix: z.string().trim().min(1).max(10).regex(/^[A-Za-z0-9-]+$/, "Letters, numbers and dashes only"),
    invoiceDueDays: z.number().int().min(0).max(365),
    paymentInstructions: z.string().trim().max(600),
    taxEnabled: z.boolean(),
    taxLabel: z.string().trim().max(20),
    taxRateBps: z.number().int().min(0).max(5000),
    taxRegistrationNo: z.string().trim().max(60),
    lowStockAlerts: z.boolean(),
    language: z.enum(["en", "ms"]),
  })
  .superRefine((v, ctx) => {
    if (v.taxEnabled && v.taxRateBps <= 0) ctx.addIssue({ code: "custom", path: ["taxRateBps"], message: "Enter a tax rate above 0%" });
    if (v.taxEnabled && !v.taxRegistrationNo) ctx.addIssue({ code: "custom", path: ["taxRegistrationNo"], message: "Enter your SST registration number" });
  });
export type InvoiceSettingsInput = z.infer<typeof zInvoiceSettingsInput>;

export function updateBusinessProfile(db: Database, ctx: Ctx, raw: BusinessProfileInput): void {
  Object.assign(db.business, zBusinessProfileInput.parse(raw));
  logActivity(db, ctx, "settings_updated", "Business profile updated", "settings", null);
}

export function updateBusinessSettings(db: Database, ctx: Ctx, raw: InvoiceSettingsInput): void {
  Object.assign(db.settings, zInvoiceSettingsInput.parse(raw));
  logActivity(db, ctx, "settings_updated", "Settings updated", "settings", null);
}
