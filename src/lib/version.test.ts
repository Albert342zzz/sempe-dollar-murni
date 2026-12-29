import { describe, expect, it } from "vitest";
import { versionLabel } from "@/lib/version";

describe("versionLabel", () => {
  it("adds the commit to a candidate only", () => {
    expect(versionLabel("1.1.0-rc.1", "7350fc1aa0b1c2")).toBe("1.1.0-rc.1 (7350fc1)");
    expect(versionLabel("1.1.0-rc.1")).toBe("1.1.0-rc.1");
    expect(versionLabel("1.1.0", "7350fc1aa0b1c2")).toBe("1.1.0");
  });
});
