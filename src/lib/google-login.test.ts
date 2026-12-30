import { createHash } from "node:crypto";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type JWTVerifyGetKey } from "jose";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { authorizeUrl, checkIdToken, googleAccount, newAttempt, readAttempt } from "./google-login";
import { googleLoginUrl } from "./login-provider";

const CLIENT = "client-1.apps.googleusercontent.com";
const NONCE = "n".repeat(43);
let sign: (claims?: Record<string, unknown>, other?: boolean) => Promise<string>;
let keys: JWTVerifyGetKey;

beforeAll(async () => {
  const [google, stranger] = await Promise.all([generateKeyPair("RS256"), generateKeyPair("RS256")]);
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(google.publicKey)), kid: "k1", alg: "RS256" }] });
  sign = (claims = {}, other = false) => {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({ iss: "https://accounts.google.com", aud: CLIENT, sub: "42", iat: now, exp: now + 3600, nonce: NONCE, email: "Ibu@Example.com", email_verified: true, given_name: "Ibu", ...claims })
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .sign((other ? stranger : google).privateKey);
  };
});
afterEach(() => vi.unstubAllGlobals());

describe("the ID token from Google", () => {
  it("gives the account when everything matches", async () => {
    expect(await checkIdToken(await sign(), NONCE, CLIENT, keys)).toEqual({ id: "42", email: "ibu@example.com", name: "Ibu" });
  });

  it("is refused when anything doesn't", async () => {
    const bad: Record<string, Promise<string>> = {
      "another app": sign({ aud: "someone-else" }),
      "another issuer": sign({ iss: "https://evil.example" }),
      "another attempt": sign({ nonce: "x" }),
      "no nonce": sign({ nonce: undefined }),
      "email not verified": sign({ email_verified: false }),
      "no email": sign({ email: undefined }),
      expired: sign({ exp: Math.floor(Date.now() / 1000) - 60 }),
      "no expiry": sign({ exp: undefined }),
      "signed by someone else": sign({}, true),
    };
    for (const [why, token] of Object.entries(bad)) await expect(checkIdToken(await token, NONCE, CLIENT, keys), why).rejects.toThrow();
  });
});

describe("one attempt", () => {
  it("sends the challenge to Google, never the verifier", () => {
    const a = newAttempt("/admin/sales");
    const url = new URL(authorizeUrl(a, CLIENT, "https://site.example/auth/google/callback"));
    expect(url.origin).toBe("https://accounts.google.com");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ client_id: CLIENT, redirect_uri: "https://site.example/auth/google/callback", state: a.state, nonce: a.nonce, code_challenge_method: "S256" });
    expect(url.searchParams.get("code_challenge")).toBe(createHash("sha256").update(a.verifier).digest("base64url"));
    expect(url.href).not.toContain(a.verifier);
  });

  it("is random each time and survives the cookie; a broken cookie doesn't count", () => {
    const a = newAttempt("/admin");
    expect(newAttempt("/admin").state).not.toBe(a.state);
    expect(readAttempt(JSON.stringify(a))).toEqual(a);
    for (const bad of [undefined, "", "{", "null", "{}", JSON.stringify({ ...a, state: "" }), JSON.stringify({ ...a, nonce: 1 })]) expect(readAttempt(bad)).toBeNull();
  });

  it("fails without showing Google's answer when the code is refused", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ error: "invalid_grant", access_token: "secret" }, { status: 400 }));
    const failed = googleAccount("code", newAttempt(""), { id: CLIENT, secret: "s" }, "https://site.example/cb");
    await expect(failed).rejects.toThrow(/^Google token endpoint: 400 invalid_grant$/);
  });
});

it("starts on the site's own address", () => {
  expect(googleLoginUrl("", "https://site.example")).toBe("https://site.example/auth/google");
  expect(googleLoginUrl("/admin/sales?y=2027", "https://site.example/")).toBe("https://site.example/auth/google?next=%2Fadmin%2Fsales%3Fy%3D2027");
  expect(googleLoginUrl("/admin", undefined)).toBe("/auth/google?next=%2Fadmin");
});
