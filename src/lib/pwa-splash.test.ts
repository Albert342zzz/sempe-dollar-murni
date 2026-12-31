import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { splashImages } from "./pwa-splash";

describe("splashImages", () => {
  // An iPhone ignores an image of any other size and opens on a blank screen.
  it.each(splashImages)("$url exists at the size in its name", ({ url }) => {
    const file = `public${url}`;
    expect(existsSync(file)).toBe(true);
    const png = readFileSync(file);
    expect(url).toContain(`/${png.readUInt32BE(16)}x${png.readUInt32BE(20)}.png`);
  });
});
