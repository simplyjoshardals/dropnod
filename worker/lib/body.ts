import type { Context } from "hono";
import type { ZodMiniType } from "zod/mini";
import { fieldErrors } from "../../shared/schemas";
import { apiError } from "./errors";

export const MAX_BODY_BYTES = 4096;

/**
 * Reads the JSON body and checks it with one of the shared schemas.
 * Returns the checked data, or the error response to send (too large, not JSON, or field errors).
 */
export async function readBody<T>(
  c: Context<{ Bindings: Env }>,
  schema: ZodMiniType<T>,
): Promise<{ data: T } | { response: Response }> {
  const tooLarge = () => ({ response: apiError(c, "INVALID_INPUT", { fields: { _: "Request is too large." } }) });
  const declared = Number(c.req.header("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return tooLarge();
  const text = await c.req.text();
  if (text.length > MAX_BODY_BYTES) return tooLarge();

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { response: apiError(c, "INVALID_INPUT", { fields: { _: "Send JSON." } }) };
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) return { response: apiError(c, "INVALID_INPUT", { fields: fieldErrors(parsed.error) }) };
  return { data: parsed.data };
}
