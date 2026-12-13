import { afterEach, describe, expect, it, vi } from "vitest";
import { randomPin } from "../../worker/lib/pin";

afterEach(() => vi.restoreAllMocks());

describe("randomPin", () => {
  it("is always four digits, including leading zeros", () => {
    for (let i = 0; i < 500; i++) expect(randomPin()).toMatch(/^\d{4}$/);
    vi.spyOn(crypto, "getRandomValues").mockImplementation(((a: Uint32Array) => {
      a[0] = 7;
      return a;
    }) as never);
    expect(randomPin()).toBe("0007");
  });

  it("throws away values from the biased top slice and draws again", () => {
    const draws = [4_294_967_295, 4_294_960_000, 12];
    const spy = vi.spyOn(crypto, "getRandomValues").mockImplementation(((a: Uint32Array) => {
      a[0] = draws.shift() as number;
      return a;
    }) as never);
    expect(randomPin()).toBe("0012");
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it("covers the whole range roughly evenly", () => {
    const first = new Set<string>();
    for (let i = 0; i < 4000; i++) first.add(randomPin()[0]);
    expect(first.size).toBe(10);
  });
});
