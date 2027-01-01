import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appManifest, installedApp } from "./pwa-app";

describe.each([
  ["production", false],
  ["demo", true],
])("installed app on %s", (_, demo) => {
  it("has every icon at the size it names", () => {
    for (const { src, sizes } of appManifest(demo).icons!) {
      const png = readFileSync(`public${src}`);
      expect(sizes).toBe(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`);
    }
    expect(existsSync(`public${installedApp(demo).icons}/apple-touch-icon.png`)).toBe(true);
  });
});

describe("demo and production", () => {
  it("share no name and no icon", () => {
    const [prod, demo] = [appManifest(false), appManifest(true)];
    expect(demo.short_name).not.toBe(prod.short_name);
    const prodIcons = prod.icons!.map((i) => i.src);
    for (const { src } of demo.icons!) expect(prodIcons).not.toContain(src);
  });

  it("keep the demo out of production", () => {
    expect(JSON.stringify(appManifest(false))).not.toMatch(/demo/i);
  });
});
