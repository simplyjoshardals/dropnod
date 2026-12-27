// Request bodies from docs/BACKEND_CONTRACT.md. The Worker validates with these;
// the screens use the same ones to show field errors before sending.
// Written with `zod/mini`, so the browser downloads far less (DECISIONS 059). Plain `zod` must not be imported.
import * as z from "zod/mini";
import { normalizePhone } from "./phone";

export const PHONE_MESSAGE = "Enter a Nigerian mobile number, like 0803 123 4567.";

const tooLong = (max: number) => z.maxLength(max, `Use ${max} characters or fewer.`);

const text = (max: number) => z.string({ error: "Required" }).check(z.trim(), z.minLength(1, "Required"), tooLong(max));

// Optional text: an empty box counts as "not sent", so a one-tap confirm never wipes saved details.
const optionalText = (max: number) =>
  z.pipe(
    z.optional(z.string().check(z.trim(), tooLong(max))),
    z.transform((v: string | undefined) => (v ? v : undefined)),
  );

const phone = z.pipe(
  z.string({ error: PHONE_MESSAGE }),
  z.transform((v: string, ctx) => {
    const n = normalizePhone(v);
    if (!n) ctx.issues.push({ code: "custom", message: PHONE_MESSAGE, input: v });
    return n ?? z.NEVER;
  }),
);

const optionalPhone = z.pipe(
  z.pipe(
    z.optional(z.string()),
    z.transform((v: string | undefined) => (v && v.trim() ? v : undefined)),
  ),
  z.optional(phone),
);

const version = z.number().check(z.int(), z.minimum(1));
const windowStart = z.number().check(z.int(), z.positive());
const lat = z.number().check(z.minimum(-90), z.maximum(90));
const lng = z.number().check(z.minimum(-180), z.maximum(180));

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
  .check(
    z.refine((v) => Boolean(v.riderName) === Boolean(v.riderPhone), {
      path: ["riderPhone"],
      message: "Add both the rider's name and number, or leave both empty.",
    }),
  );

export const confirmSchema = z
  .object({
    version,
    landmark: optionalText(200),
    gateCode: optionalText(40),
    instruction: optionalText(200),
    lat: z.optional(lat),
    lng: z.optional(lng),
  })
  .check(
    z.refine((v) => (v.lat === undefined) === (v.lng === undefined), {
      path: ["lat"],
      message: "Location needs both latitude and longitude.",
    }),
  );

export const rescheduleSchema = z
  .object({ version, windowStart: z.optional(windowStart), note: optionalText(200) })
  .check(
    z.refine((v) => v.windowStart !== undefined || v.note !== undefined, {
      path: ["windowStart"],
      message: "Pick a new time or write a note.",
    }),
  );

export const riderSchema = z.object({ version, riderName: text(60), riderPhone: phone });
export const windowSchema = z.object({ version, windowStart });
export const versionOnlySchema = z.object({ version });
export const NO_PIN_REASON_MESSAGE = "Say why you are closing this without the PIN.";
// The reason is what makes a delivery without the PIN honest, so a blank one is refused in plain words.
export const noPinSchema = z.object({
  version,
  reason: z
    .string({ error: NO_PIN_REASON_MESSAGE })
    .check(z.trim(), z.minLength(1, NO_PIN_REASON_MESSAGE), tooLong(200)),
});
export const deliverSchema = z.object({
  pin: z.string().check(z.regex(/^\d{4}$/, "The PIN is 4 digits.")),
});

/** { field: first message } for the INVALID_INPUT response and for form errors. */
export function fieldErrors(error: z.core.$ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    out[key] ??= issue.message;
  }
  return out;
}
