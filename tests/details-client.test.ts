import { describe, expect, it } from "vitest";
import { DETAILS_MESSAGES, type Directions, saveDirections } from "@/lib/client/details";
import type { CustomerCard } from "@/shared/card";

const empty: Directions = { landmark: "", gateCode: "", instruction: "", pin: null };
const card = (place: Partial<CustomerCard> = {}) =>
  ({ role: "c", version: 3, landmark: null, gateCode: null, instruction: null, lat: null, lng: null, ...place }) as CustomerCard;

/** A stand-in for fetch that records what was sent. */
function server(status: number, reply: unknown) {
  const sent: unknown[] = [];
  const fetchImpl: typeof fetch = async (_url, init) => {
    sent.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify(reply), { status });
  };
  return { sent, fetchImpl };
}

const save = (directions: Partial<Directions>, fetchImpl: typeof fetch) =>
  saveDirections("token", 2, { ...empty, ...directions }, { fetchImpl });

describe("saveDirections", () => {
  it("saves a typed landmark with no location (GPS denied)", async () => {
    const { sent, fetchImpl } = server(200, card({ landmark: "Blue gate" }));
    expect((await save({ landmark: "  Blue gate " }, fetchImpl)).kind).toBe("saved");
    expect(sent).toEqual([{ version: 2, landmark: "Blue gate" }]);
  });
  it("sends the location as a pair when one is attached", async () => {
    const { sent, fetchImpl } = server(200, card());
    await save({ pin: { lat: 6.5, lng: 3.3 } }, fetchImpl);
    expect(sent).toEqual([{ version: 2, lat: 6.5, lng: 3.3 }]);
  });
  it("sends nothing when every box is empty", async () => {
    const { sent, fetchImpl } = server(200, card());
    expect(await save({ landmark: "   " }, fetchImpl)).toEqual({ kind: "empty" });
    expect(sent).toEqual([]);
  });
  it("names the field that is too long, without sending", async () => {
    const { sent, fetchImpl } = server(200, card());
    const outcome = await save({ gateCode: "x".repeat(41) }, fetchImpl);
    expect(outcome).toEqual({ kind: "invalid", fields: { gateCode: "Use 40 characters or fewer." } });
    expect(sent).toEqual([]);
  });
  it("shows the fresh card when the pass changed", async () => {
    const fresh = card({ landmark: "Saved elsewhere" });
    const { fetchImpl } = server(409, { error: { code: "CONFLICT" }, card: fresh });
    expect(await save({ landmark: "Blue gate" }, fetchImpl)).toEqual({ kind: "changed", card: fresh });
  });
  it("counts a conflict as saved when the card already holds everything sent (a lost reply)", async () => {
    const fresh = card({ landmark: "Blue gate", gateCode: "B-2291" });
    const { fetchImpl } = server(409, { error: { code: "CONFLICT" }, card: fresh });
    expect((await save({ landmark: "Blue gate" }, fetchImpl)).kind).toBe("saved");
  });
  it("tells the other failures apart", async () => {
    const answer = async (status: number, code: string) => save({ landmark: "Blue gate" }, server(status, { error: { code } }).fetchImpl);
    expect(await answer(409, "NOT_ALLOWED")).toEqual({ kind: "reload" });
    expect(await answer(404, "GONE")).toEqual({ kind: "reload" });
    expect(await answer(429, "RATE_LIMITED")).toEqual({ kind: "failed", message: DETAILS_MESSAGES.rateLimited });
    expect(await answer(503, "UNAVAILABLE")).toEqual({ kind: "failed", message: DETAILS_MESSAGES.serverDown });
    const offline = await save({ landmark: "Blue gate" }, async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(offline).toEqual({ kind: "failed", message: DETAILS_MESSAGES.offline });
  });
  it("gives up on a slow network", async () => {
    const hang: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("", "AbortError"))));
    const outcome = await saveDirections("token", 2, { ...empty, landmark: "Blue gate" }, { fetchImpl: hang, timeoutMs: 5 });
    expect(outcome).toEqual({ kind: "failed", message: DETAILS_MESSAGES.timeout });
  });
});
