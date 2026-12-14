// Talking to the Worker. The browser decides OFFLINE and TIMEOUT (docs/BACKEND_CONTRACT.md §4).
import type { ApiError, VendorCard } from "@/shared/card";

export const REQUEST_TIMEOUT_MS = 10_000;

export type ApiResult<T> =
  | { kind: "ok"; status: number; data: T }
  | { kind: "error"; status: number; error: ApiError["error"] }
  | { kind: "offline" }
  | { kind: "timeout" };

export async function postJson<T>(
  path: string,
  body: unknown,
  options: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<ApiResult<T>> {
  const { timeoutMs = REQUEST_TIMEOUT_MS, fetchImpl = fetch } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      // not JSON: handled below
    }
    if (res.ok) return { kind: "ok", status: res.status, data: json as T };
    const error = (json as ApiError | null)?.error;
    return { kind: "error", status: res.status, error: error ?? { code: "UNAVAILABLE" } };
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return { kind: "timeout" };
    return { kind: "offline" };
  } finally {
    clearTimeout(timer);
  }
}

export function createCard(body: unknown, options?: Parameters<typeof postJson>[2]) {
  return postJson<VendorCard>("/api/cards", body, options);
}

/**
 * A call made with a private link. The token travels in the Authorization header, never in the address
 * (the address part after # is not sent anywhere, and headers are not written to our server logs).
 */
export async function authed<T>(
  method: "GET" | "POST",
  path: string,
  token: string,
  options: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<ApiResult<T>> {
  const { timeoutMs = REQUEST_TIMEOUT_MS, fetchImpl = fetch } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(path, {
      method,
      headers: { authorization: `Pass ${token}` },
      cache: "no-store",
      signal: controller.signal,
    });
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      // not JSON: handled below
    }
    if (res.ok) return { kind: "ok", status: res.status, data: json as T };
    const error = (json as ApiError | null)?.error;
    return { kind: "error", status: res.status, error: error ?? { code: "UNAVAILABLE" } };
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return { kind: "timeout" };
    return { kind: "offline" };
  } finally {
    clearTimeout(timer);
  }
}
