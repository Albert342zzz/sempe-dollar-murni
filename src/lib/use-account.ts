"use client";

import { useSyncExternalStore } from "react";
import type { User } from "@supabase/supabase-js";
import { SUPABASE_LOGIN } from "@/lib/login-provider";
import { createClient } from "@/lib/supabase/client";

// Shared account state for the header menus: one auth listener and one profile
// request for the whole app. For display only; access is enforced server-side.
export type Account =
  | { status: "loading" }
  | { status: "guest" }
  | {
      status: "user";
      id: string;
      email: string;
      displayName: string;
      isAdmin: boolean;
    };

type Profile = { nickname: string | null; isAdmin: boolean };

// Last known profile, so returning visitors see the right menu immediately.
const CACHE_KEY = "account-profile";
const LOADING: Account = { status: "loading" };

// Without Supabase there are no customer accounts, and the admin's own session
// can't be read by the browser: everyone is a guest on the public pages.
let account: Account = SUPABASE_LOGIN ? LOADING : { status: "guest" };
let currentUser: User | null = null;
let started = false;
let requestId = 0; // ignores responses from an earlier user/request
const listeners = new Set<() => void>();

function set(next: Account) {
  account = next;
  listeners.forEach((l) => l());
}

function readCache(userId: string): Profile | null {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null");
    if (c?.userId !== userId) return null;
    return { nickname: c.nickname ?? null, isAdmin: c.isAdmin === true };
  } catch {
    return null;
  }
}

function writeCache(userId: string, profile: Profile | null) {
  try {
    if (profile) {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ userId, ...profile }));
    } else {
      localStorage.removeItem(CACHE_KEY);
    }
  } catch {
    // Storage unavailable: the profile is simply fetched every time.
  }
}

function show(user: User, profile: Profile | null) {
  const meta = user.user_metadata ?? {};
  const fullName: string = meta.full_name || meta.name || user.email || "Akun";
  set({
    status: "user",
    id: user.id,
    email: user.email ?? "",
    displayName: profile?.nickname || fullName.split(" ")[0],
    isAdmin: profile?.isAdmin ?? false,
  });
}

async function loadProfile(user: User) {
  const id = ++requestId;
  try {
    const res = await fetch("/api/profile", { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`profile ${res.status}`);
    const p = await res.json();
    if (id !== requestId) return;
    // null = signed in but hasn't completed their profile yet.
    const profile: Profile | null = p && {
      nickname: p.nickname ?? null,
      isAdmin: p.role === "ADMIN",
    };
    writeCache(user.id, profile);
    show(user, profile);
  } catch {
    // Keep what's shown; without a cached profile, fall back to a plain user.
    if (id === requestId && account.status !== "user") show(user, null);
  }
}

function start() {
  started = true;
  if (!SUPABASE_LOGIN) return;
  // Fires right away with the stored session, then on every auth change.
  createClient().auth.onAuthStateChange((_event, session) => {
    const user = session?.user ?? null;
    if (!user) {
      currentUser = null;
      requestId++;
      writeCache("", null);
      set({ status: "guest" });
      return;
    }
    // Token refreshes and tab focus re-emit the same user: nothing to reload.
    if (currentUser?.id === user.id) return;
    currentUser = user;
    const cached = readCache(user.id);
    if (cached) show(user, cached);
    else set(LOADING);
    void loadProfile(user);
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!started) start();
  return () => {
    listeners.delete(listener);
  };
}

export function useAccount(): Account {
  return useSyncExternalStore(
    subscribe,
    () => account,
    () => LOADING
  );
}

// Call after the profile changes (e.g. the nickname was just saved).
export async function refreshAccount() {
  if (currentUser) await loadProfile(currentUser);
}
