"use client";

import { useAccount } from "@/lib/use-account";

// Hook: true/false when the ADMIN role is known, null while still checking
// (so callers can avoid rendering transitional UI before the status settles).
export function useIsAdmin(): boolean | null {
  const account = useAccount();
  if (account.status === "loading") return null;
  return account.status === "user" && account.isAdmin;
}
