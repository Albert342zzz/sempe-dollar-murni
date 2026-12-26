// The admin session: a signed cookie, issued only to accounts whose role is
// ADMIN. It lasts 30 days from the last visit, so daily users on a phone don't
// have to sign in again; the role itself is checked again in the database
// every hour (see session-check.ts), so removing an admin takes effect quickly.

import { SignJWT, jwtVerify, type JWTPayload } from "jose";

export const SESSION_COOKIE = "admin_session";

const DAY = 24 * 60 * 60;
export const SESSION_SECONDS = 30 * DAY;
export const RECHECK_SECONDS = 60 * 60;
// Actions and API routes refuse a session whose role check is older than this.
// The proxy renews it after an hour, so only a request that went around the
// proxy (or a database outage) can get here with an older one.
export const MAX_UNCHECKED_SECONDS = 2 * RECHECK_SECONDS;

const secret = () => new TextEncoder().encode(process.env.AUTH_SECRET);

export async function createSession(email: string): Promise<string> {
  return new SignJWT({ email })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_SECONDS}s`)
    .sign(secret());
}

// Verify a session token; null if invalid or expired.
export async function verifySession(token?: string): Promise<JWTPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload;
  } catch {
    return null;
  }
}

// Seconds since the role was last checked (the token is issued at each check).
export function sessionAge(session: JWTPayload, now = Date.now()): number {
  return typeof session.iat === "number" ? now / 1000 - session.iat : Infinity;
}

export const sessionCookieOptions = () =>
  ({
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: SESSION_SECONDS,
    path: "/",
  }) as const;
