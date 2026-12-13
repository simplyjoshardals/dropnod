import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { ErrorCode } from "../../shared/card";

// HTTP status for each code: the table in docs/BACKEND_CONTRACT.md §4.
const STATUS: Record<ErrorCode, ContentfulStatusCode> = {
  INVALID_INPUT: 400,
  FORBIDDEN: 403,
  GONE: 404,
  CONFLICT: 409,
  NOT_ALLOWED: 409,
  WRONG_PIN: 422,
  PIN_LOCKED: 423,
  RATE_LIMITED: 429,
  UNAVAILABLE: 503,
};

export function apiError(
  c: Context,
  code: ErrorCode,
  extra: { fields?: Record<string, string>; triesLeft?: number } = {},
) {
  return c.json({ error: { code, ...extra } }, STATUS[code]);
}
