// The key a form sends along so that trying again never saves twice (see
// lib/save-once.ts). Client-safe.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isRequestKey = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

// crypto.randomUUID only exists on https and localhost, not when a phone opens
// the development server by its IP address.
export function newRequestKey(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
