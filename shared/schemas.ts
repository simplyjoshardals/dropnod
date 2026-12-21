// Request bodies from docs/BACKEND_CONTRACT.md. The Worker validates with these;
// the screens use the same ones to show field errors before sending.
import { z } from "zod";
import { normalizePhone } from "./phone";

export const PHONE_MESSAGE = "Enter a Nigerian mobile number, like 0803 123 4567.";

const text = (max: number) =>
  z.string({ error: "Required" }).trim().min(1, "Required").max(max, `Use ${max} characters or fewer.`);

// Optional text: an empty box counts as "not sent", so a one-tap confirm never wipes saved details.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use ${max} characters or fewer.`)
    .optional()
    .transform((v) => (v ? v : undefined));

const phone = z
  .string({ error: PHONE_MESSAGE })
  .transform((v, ctx) => {
    const n = normalizePhone(v);
    if (!n) ctx.addIssue({ code: "custom", message: PHONE_MESSAGE });
    return n ?? z.NEVER;
  });

const optionalPhone = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v : undefined))
  .pipe(phone.optional());

const version = z.number().int().min(1);
const windowStart = z.number().int().positive();
const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);

export const createCardSchema = z
  .object({
    requestId: z.uuid({ error: "Missing or invalid request id." }),
    vendorName: text(60),
    vendorPhone: phone,
    buyerName: text(60),
    buyerPhone: optionalPhone,
    item: text(100),
    windowStart,
    riderName: optionalText(60),
    riderPhone: optionalPhone,
    contactOptIn: z.boolean(),
  })
  .refine((v) => Boolean(v.riderName) === Boolean(v.riderPhone), {
    path: ["riderPhone"],
    message: "Add both the rider's name and number, or leave both empty.",
  });

export const confirmSchema = z
  .object({
    version,
    landmark: optionalText(200),
    gateCode: optionalText(40),
    instruction: optionalText(200),
    lat: lat.optional(),
    lng: lng.optional(),
  })
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), {
    path: ["lat"],
    message: "Location needs both latitude and longitude.",
  });

export const rescheduleSchema = z
  .object({ version, windowStart: windowStart.optional(), note: optionalText(200) })
  .refine((v) => v.windowStart !== undefined || v.note !== undefined, {
    path: ["windowStart"],
    message: "Pick a new time or write a note.",
  });

export const riderSchema = z.object({ version, riderName: text(60), riderPhone: phone });
export const windowSchema = z.object({ version, windowStart });
export const versionOnlySchema = z.object({ version });
export const NO_PIN_REASON_MESSAGE = "Say why you are closing this without the PIN.";
// The reason is what makes a delivery without the PIN honest, so a blank one is refused in plain words.
export const noPinSchema = z.object({
  version,
  reason: z
    .string({ error: NO_PIN_REASON_MESSAGE })
    .trim()
    .min(1, NO_PIN_REASON_MESSAGE)
    .max(200, "Use 200 characters or fewer."),
});
export const deliverSchema = z.object({
  pin: z.string().regex(/^\d{4}$/, "The PIN is 4 digits."),
});

/** { field: first message } for the INVALID_INPUT response and for form errors. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    out[key] ??= issue.message;
  }
  return out;
}
