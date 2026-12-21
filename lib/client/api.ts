// Talking to the Worker. The browser decides OFFLINE and TIMEOUT (docs/BACKEND_CONTRACT.md §4).
import type { ApiError, VendorCard } from "@/shared/card";

export const REQUEST_TIMEOUT_MS = 10_000;

export type ApiResult<T> =
  | { kind: "ok"; status: number; data: T }
  | { kind: "error"; status: number; error: ApiError["error"]; card?: ApiError["card"] }
  | { kind: "offline" }
  | { kind: "timeout" };

/** The one place that sends a request, so every call times out, goes offline and reads errors the same way. */
async function send<T>(
  path: string,
  init: RequestInit,
  options: { timeoutMs?: number; fetchImpl?: typeof fetch },
): Promise<ApiResult<T>> {
  const { timeoutMs = REQUEST_TIMEOUT_MS, fetchImpl = fetch } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(path, { ...init, signal: controller.signal });
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      // not JSON: handled below
    }
    if (res.ok) return { kind: "ok", status: res.status, data: json as T };
    const body = json as ApiError | null;
    return { kind: "error", status: res.status, error: body?.error ?? { code: "UNAVAILABLE" }, card: body?.card };
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return { kind: "timeout" };
    return { kind: "offline" };
  } finally {
    clearTimeout(timer);
  }
}

export function postJson<T>(
  path: string,
  body: unknown,
  options: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<ApiResult<T>> {
  return send<T>(
    path,
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
    options,
  );
}

export function createCard(body: unknown, options?: Parameters<typeof postJson>[2]) {
  return postJson<VendorCard>("/api/cards", body, options);
}

/**
 * A call made with a private link. The token travels in the Authorization header, never in the address
 * (the address part after # is not sent anywhere, and headers are not written to our server logs).
 */
export function authed<T>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  token: string,
  options: { body?: unknown; timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { authorization: `Pass ${token}` };
  const init: RequestInit = { method, headers, cache: "no-store" };
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
    init.body = JSON.stringify(options.body);
  }
  return send<T>(path, init, options);
}
