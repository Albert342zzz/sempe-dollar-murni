import { SignJWT } from "jose";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createSession, sessionAge, verifySession } from "./auth";
import { safePath } from "./safe-path";
import { checkSession } from "./session-check";

const SECRET = "test-secret-0123456789abcdef0123456789";
const old = (hours: number, email = "a@example.com", secret = SECRET) =>
  new SignJWT({ email })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt(Math.floor(Date.now() / 1000) - hours * 3600)
    .setExpirationTime("30d")
    .sign(new TextEncoder().encode(secret));

beforeAll(() => {
  process.env.AUTH_SECRET = SECRET;
});

describe("admin session", () => {
  it("doesn't ask the database again within the hour", async () => {
    const look = vi.fn();
    expect(await checkSession(await createSession("a@example.com"), look)).toEqual({ ok: true });
    expect(look).not.toHaveBeenCalled();
  });

  it("renews after the hour while the account is still an admin", async () => {
    const res = await checkSession(await old(5), async () => true);
    expect(res.ok).toBe(true);
    const renewed = await verifySession(res.ok ? res.renewed : undefined);
    expect(renewed?.email).toBe("a@example.com");
    expect(sessionAge(renewed!)).toBeLessThan(5);
  });

  it("ends when the account is no longer an admin", async () => {
    expect(await checkSession(await old(5), async () => false)).toEqual({ ok: false });
  });

  it("doesn't sign out, or renew, when the database can't be reached", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await checkSession(await old(5), async () => Promise.reject(new Error("down")))).toEqual({ ok: true });
    log.mockRestore();
  });

  it("refuses a missing, forged or expired token", async () => {
    expect(await checkSession(undefined)).toEqual({ ok: false });
    expect(await checkSession(await old(0, "a@example.com", "another-secret-0123456789abcdef01234"))).toEqual({ ok: false });
    const expired = await new SignJWT({ email: "a@example.com" }).setProtectedHeader({ alg: "HS256" }).setIssuedAt(1).setExpirationTime(2).sign(new TextEncoder().encode(SECRET));
    expect(await checkSession(expired)).toEqual({ ok: false });
  });
});

describe("safePath", () => {
  it("keeps paths on this site", () => {
    expect(safePath("/admin/sales?y=2027&m=1")).toBe("/admin/sales?y=2027&m=1");
    expect(safePath(null, "/admin")).toBe("/admin");
  });
  it("refuses other sites", () => {
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "@evil.com", ".evil.com", "/.//evil.com", "/\t/evil.com", "javascript:alert(1)"]) {
      expect(safePath(bad), bad).toBe("/");
    }
  });
});
