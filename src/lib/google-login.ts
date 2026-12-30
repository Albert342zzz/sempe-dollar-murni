// Signing in with Google without Supabase: OpenID Connect, the authorization
// code flow with PKCE (https://developers.google.com/identity/openid-connect).
//
//   1. app/auth/google sends the browser to Google with three random values,
//      which it also keeps in a short-lived cookie.
//   2. Google sends the browser back to app/auth/google/callback with a code.
//   3. The server trades the code for an ID token: a signed note from Google
//      saying which account this is. It only counts when every check passes.
//
// `state` proves the answer belongs to this browser, `nonce` that the token
// belongs to this attempt, and the PKCE verifier makes a stolen code useless.

import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

const AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export const ATTEMPT_COOKIE = "google_login";
export const ATTEMPT_SECONDS = 600;

export type Attempt = { state: string; nonce: string; verifier: string; next: string };
export type GoogleAccount = { id: string; email: string; name: string };
export type GoogleClient = { id: string; secret: string };

// The OAuth client from the Google Cloud Console, or null when not set up.
export function googleClient(): GoogleClient | null {
  const id = process.env.GOOGLE_CLIENT_ID;
  const secret = process.env.GOOGLE_CLIENT_SECRET;
  return id && secret ? { id, secret } : null;
}

export function newAttempt(next: string): Attempt {
  const random = () => randomBytes(32).toString("base64url");
  return { state: random(), nonce: random(), verifier: random(), next };
}

export function readAttempt(cookie: string | undefined): Attempt | null {
  try {
    const a = JSON.parse(cookie ?? "null");
    const ok = a && [a.state, a.nonce, a.verifier].every((v) => typeof v === "string" && v.length >= 40);
    return ok ? { state: a.state, nonce: a.nonce, verifier: a.verifier, next: typeof a.next === "string" ? a.next : "" } : null;
  } catch {
    return null;
  }
}

export function authorizeUrl(attempt: Attempt, clientId: string, redirectUri: string): string {
  const url = new URL(AUTHORIZE);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge: createHash("sha256").update(attempt.verifier).digest("base64url"),
    code_challenge_method: "S256",
    // A shared phone may be signed in to several accounts: always ask which.
    prompt: "select_account",
  }).toString();
  return url.toString();
}

// The code from Google → the account. Throws when anything doesn't match.
export async function googleAccount(code: string, attempt: Attempt, client: GoogleClient, redirectUri: string): Promise<GoogleAccount> {
  const res = await fetch(TOKEN, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: client.id,
      client_secret: client.secret,
      redirect_uri: redirectUri,
      code_verifier: attempt.verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || typeof body?.id_token !== "string") {
    // Google's short reason ("invalid_client", "redirect_uri_mismatch"); the
    // rest of the answer may hold tokens and stays out of the log.
    throw new Error(`Google token endpoint: ${res.status} ${typeof body?.error === "string" ? body.error : ""}`.trim());
  }
  return checkIdToken(body.id_token, attempt.nonce, client.id);
}

export async function checkIdToken(token: string, nonce: string, clientId: string, keys: JWTVerifyGetKey = googleKeys): Promise<GoogleAccount> {
  const { payload } = await jwtVerify(token, keys, {
    issuer: ISSUERS,
    audience: clientId,
    algorithms: ["RS256"],
    requiredClaims: ["exp", "sub"],
    clockTolerance: 30,
  });
  if (payload.nonce !== nonce) throw new Error("ID token: wrong nonce");
  if (payload.email_verified !== true || typeof payload.email !== "string") throw new Error("ID token: email not verified");
  const name = [payload.given_name, payload.name].find((n): n is string => typeof n === "string" && n.trim() !== "");
  return { id: payload.sub!, email: payload.email.toLowerCase(), name: name ?? "" };
}
