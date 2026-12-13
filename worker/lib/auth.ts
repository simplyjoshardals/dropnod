import type { Context } from "hono";
import type { Role } from "../../shared/status";
import { apiError } from "./errors";
import { authorize } from "./tokens";
import type { CardRow } from "./types";

/** `Authorization: Pass <token>`. Anything else is treated as no token. */
export function tokenFromHeader(header: string | undefined): string | null {
  const match = /^Pass ([^\s]+)$/.exec(header ?? "");
  return match ? match[1] : null;
}

/**
 * Turns the request's token into a card and a role, or the error to send back.
 * Every kind of failure (no header, wrong shape, forged, expired card, replaced rider link) gives the
 * same GONE, so nobody can use the answer to learn which part was wrong. A valid token used for
 * something its role may not do gives FORBIDDEN. A missing secret throws, and the Worker answers 503.
 */
export async function requireRole(
  c: Context<{ Bindings: Env }>,
  allowed: readonly Role[],
): Promise<{ card: CardRow; role: Role } | { response: Response }> {
  const token = tokenFromHeader(c.req.header("authorization"));
  if (!token) return { response: apiError(c, "GONE") };
  const auth = await authorize(c.env, token);
  if (!auth) return { response: apiError(c, "GONE") };
  if (!allowed.includes(auth.role)) return { response: apiError(c, "FORBIDDEN") };
  return auth;
}
