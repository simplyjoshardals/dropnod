import type { Context } from "hono";
import type { Role } from "../../shared/status";
import { apiError } from "./errors";
import { overLimit } from "./rateLimit";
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
 *
 * Every request that can change something (anything but GET) is also limited here, so a new action cannot be added
 * without a limit. The key is the pass and the role, so one person's taps never use up another's.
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
  if (c.req.method !== "GET" && (await overLimit(c.env.CHANGE_LIMIT, `${auth.card.id}:${auth.role}`))) {
    return { response: apiError(c, "RATE_LIMITED") };
  }
  return auth;
}
