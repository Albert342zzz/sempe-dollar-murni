import { afterEach, describe, expect, it, vi } from "vitest";
import { isRequestKey, newRequestKey } from "@/lib/request-key";

afterEach(() => vi.unstubAllGlobals());

describe("request keys", () => {
  it("are valid and different every time", () => {
    const keys = Array.from({ length: 50 }, newRequestKey);
    expect(keys.every(isRequestKey)).toBe(true);
    expect(new Set(keys).size).toBe(50);
  });
  it("also work without crypto.randomUUID (http on a phone)", () => {
    const { crypto } = globalThis;
    vi.stubGlobal("crypto", { getRandomValues: (a: Uint8Array) => crypto.getRandomValues(a) });
    expect(isRequestKey(newRequestKey())).toBe(true);
  });
  it("refuses anything else", () => {
    for (const v of [undefined, null, 3, "", "abc", `${newRequestKey()}x`]) expect(isRequestKey(v)).toBe(false);
  });
});
