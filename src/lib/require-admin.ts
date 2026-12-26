import { cookies } from "next/headers";
import { MAX_UNCHECKED_SECONDS, SESSION_COOKIE, sessionAge, verifySession } from "@/lib/auth";

// Check the admin session from the cookie (used in Server Actions and Route
// Handlers). Actions can be called on any page's address, also ones the proxy
// doesn't guard, so this also refuses a session whose role check is old.
export async function isAdmin(): Promise<boolean> {
  const session = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  return session !== null && sessionAge(session) < MAX_UNCHECKED_SECONDS;
}
