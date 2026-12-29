import { describe, expect, it } from "vitest";
import { problem, section } from "./release-notes.mjs";

const log = `# Changelog

## 1.1.0 — in progress

- Next

## 1.0.10 — 2027-01-05

- Ten

## 1.0.1 — 2027-01-02

### Fixed
- One

## 1.0.0 — 2027-01-01
`;

describe("release notes", () => {
  it("takes one version's part, not a longer number's", () => {
    expect(section(log, "1.0.1")?.notes).toBe("### Fixed\n- One");
    expect(section(log.replace(/\n/g, "\r\n"), "1.0.10")?.notes).toBe("- Ten");
    expect(section(log, "2.0.0")).toBeNull();
  });

  it("lets only a finished version through", () => {
    expect(problem(log, "1.0.1")).toBeNull();
    expect(problem(log, "1.1.0-rc.1")).toContain("-rc");
    expect(problem(log, "1.1.0")).toContain("release date");
    expect(problem(log, "2.0.0")).toContain("no \"## 2.0.0\"");
    expect(problem(log, "1.0.0")).toContain("empty");
  });
});
