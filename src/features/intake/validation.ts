import { z } from "zod";
import { daysUntil } from "@/lib/dates";

export const MAX_COPY = 20_000;
export const MAX_FILE_BYTES = 4 * 1024 * 1024;

const isRealDate = (value: string) => {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};

export const assetDetails = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Give the ad a name of at least 3 characters.")
    .max(120, "Keep the name under 120 characters."),
  product: z.enum(["loan", "card", "mortgage"], "Choose a product."),
  channel: z.enum(["email", "landing_page", "social", "display", "direct_mail", "sms"], "Choose where it will run."),
  audience: z.enum(["general", "existing", "prescreened"], "Choose who will see it."),
  duration: z.enum(["once", "ongoing"], "Choose how long it will run."),
  launchDate: z
    .string()
    .refine((v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && isRealDate(v), "Choose a launch date.")
    .refine((v) => !/^\d{4}-\d{2}-\d{2}$/.test(v) || daysUntil(v) >= 0, "The launch date is in the past."),
  rushReason: z.string().trim().max(300, "Keep the reason under 300 characters.").nullable(),
});

export const assetCopy = z.object({
  body: z
    .string()
    .trim()
    .min(10, "Add the ad's copy, at least 10 characters.")
    .max(MAX_COPY, "Keep the copy under 20,000 characters."),
  sourceUrl: z.string().trim().max(2000).nullable(),
  uploadId: z.uuid().nullable(),
});

export const RUSH_REASON_NEEDED = "Say why it can't wait.";

export const newAsset = assetDetails.extend(assetCopy.shape);
export type NewAssetInput = z.infer<typeof newAsset>;

/** What the pre-check needs. Someone can check their words before they've filled in the rest. */
export const draftToCheck = newAsset.pick({
  product: true,
  channel: true,
  audience: true,
  body: true,
  sourceUrl: true,
  uploadId: true,
});
export type DraftToCheck = z.infer<typeof draftToCheck>;

/** The first problem for each field, ready to show beside it. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) errors[String(issue.path[0] ?? "form")] ??= issue.message;
  return errors;
}

/** Reads the file's first bytes, because a file name or type from the browser can't be trusted. */
export function detectFileType(data: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | "application/pdf" | null {
  const starts = (...bytes: number[]) => bytes.every((byte, i) => data[i] === byte);
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x52, 0x49, 0x46, 0x46) && data[8] === 0x57 && data[9] === 0x45 && data[10] === 0x42 && data[11] === 0x50)
    return "image/webp";
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf";
  return null;
}
