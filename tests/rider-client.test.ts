import { describe, expect, it } from "vitest";
import { RIDER_MESSAGES, type RiderDetails, saveRider } from "@/lib/client/rider";
import type { VendorCard } from "@/shared/card";

const card = (over: Partial<VendorCard> = {}) =>
  ({
    role: "v",
    version: 3,
    rider: { name: "Musa", phone: "2349011112222" },
    links: { vendor: "/v/#v", customer: "/c/#c", rider: "/r/#r" },
    ...over,
  }) as VendorCard;

/** A stand-in for fetch that records what was sent. */
function server(status: number, reply: unknown) {
  const sent: { method?: string; url: string; body: unknown }[] = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    sent.push({ method: init?.method, url: String(url), body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify(reply), { status });
  };
  return { sent, fetchImpl };
}

const kola: RiderDetails = { name: "  Kola ", phone: "0802 333 4444" };
const save = (rider: Partial<RiderDetails>, fetchImpl: typeof fetch) => saveRider("token", 2, { ...kola, ...rider }, { fetchImpl });

describe("saveRider", () => {
  it("sends a PUT with the version, the trimmed name and the number as 234XXXXXXXXXX", async () => {
    const fresh = card({ rider: { name: "Kola", phone: "2348023334444" } });
    const { sent, fetchImpl } = server(200, fresh);
    expect(await save({}, fetchImpl)).toEqual({ kind: "saved", card: fresh });
    expect(sent).toEqual([
      { method: "PUT", url: "/api/card/rider", body: { version: 2, riderName: "Kola", riderPhone: "2348023334444" } },
    ]);
  });

  it("names the field that is wrong, without sending", async () => {
    const { sent, fetchImpl } = server(200, card());
    const noName = await save({ name: "   " }, fetchImpl);
    expect(noName.kind).toBe("invalid");
    expect(noName.kind === "invalid" && Object.keys(noName.fields)).toEqual(["riderName"]);
    const badPhone = await save({ phone: "12345" }, fetchImpl);
    expect(badPhone.kind === "invalid" && Object.keys(badPhone.fields)).toEqual(["riderPhone"]);
    const tooLong = await save({ name: "x".repeat(61) }, fetchImpl);
    expect(tooLong.kind === "invalid" && Object.keys(tooLong.fields)).toEqual(["riderName"]);
    expect(sent).toEqual([]);
  });

  it("names both fields when both are empty", async () => {
    const { fetchImpl } = server(200, card());
    const outcome = await save({ name: "", phone: "" }, fetchImpl);
    expect(outcome.kind === "invalid" && Object.keys(outcome.fields).sort()).toEqual(["riderName", "riderPhone"]);
  });

  it("passes on the server's field messages", async () => {
    const fields = { riderPhone: "Enter a Nigerian mobile number." };
    const { fetchImpl } = server(400, { error: { code: "INVALID_INPUT", fields } });
    expect(await save({}, fetchImpl)).toEqual({ kind: "invalid", fields });
  });

  it("shows the fresh card when the pass changed and the rider is not the one typed", async () => {
    const fresh = card({ version: 4 });
    const { fetchImpl } = server(409, { error: { code: "CONFLICT" }, card: fresh });
    expect(await save({}, fetchImpl)).toEqual({ kind: "changed", card: fresh });
  });

  it("counts a conflict as saved when the card already holds the rider sent (a lost reply)", async () => {
    const fresh = card({ rider: { name: "Kola", phone: "2348023334444" } });
    const { fetchImpl } = server(409, { error: { code: "CONFLICT" }, card: fresh });
    expect(await save({}, fetchImpl)).toEqual({ kind: "saved", card: fresh });
  });

  it("does not count a conflict as saved when only the name matches", async () => {
    const fresh = card({ rider: { name: "Kola", phone: "2349099999999" } });
    const { fetchImpl } = server(409, { error: { code: "CONFLICT" }, card: fresh });
    expect((await save({}, fetchImpl)).kind).toBe("changed");
  });

  it("tells the other failures apart", async () => {
    const answer = async (status: number, code: string) => save({}, server(status, { error: { code } }).fetchImpl);
    expect(await answer(409, "NOT_ALLOWED")).toEqual({ kind: "reload" });
    expect(await answer(404, "GONE")).toEqual({ kind: "reload" });
    expect(await answer(403, "FORBIDDEN")).toEqual({ kind: "reload" });
    expect(await answer(429, "RATE_LIMITED")).toEqual({ kind: "failed", message: RIDER_MESSAGES.rateLimited });
    expect(await answer(503, "UNAVAILABLE")).toEqual({ kind: "failed", message: RIDER_MESSAGES.serverDown });
    expect(await answer(500, "INTERNAL")).toEqual({ kind: "failed", message: RIDER_MESSAGES.serverDown });
  });

  it("reloads when the answer is not a vendor card", async () => {
    const { fetchImpl } = server(200, { role: "r" });
    expect(await save({}, fetchImpl)).toEqual({ kind: "reload" });
  });

  it("says so when the network is down, and when it is too slow", async () => {
    const offline = await save({}, async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(offline).toEqual({ kind: "failed", message: RIDER_MESSAGES.offline });
    const hang: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("", "AbortError"))));
    const slow = await saveRider("token", 2, kola, { fetchImpl: hang, timeoutMs: 5 });
    expect(slow).toEqual({ kind: "failed", message: RIDER_MESSAGES.timeout });
  });
});
