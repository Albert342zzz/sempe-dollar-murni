"use client";

// Keeps the open admin page up to date with what another admin saves, without
// reloading. What is being typed stays: only the page's data is fetched again.

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export const CHANGED_EVENT = "admin:changed";

const BUSY_MS = 5_000;
const IDLE_MS = 20_000; // nobody touched the screen for a while
const IDLE_AFTER_MS = 2 * 60_000;

export default function LiveRefresh() {
  const router = useRouter();

  useEffect(() => {
    let known: number | null = null;
    let timer = 0;
    let asking = false;
    let stopped = false;
    let lastTouch = Date.now();

    const plan = () => {
      window.clearTimeout(timer);
      if (stopped || document.hidden) return;
      timer = window.setTimeout(ask, Date.now() - lastTouch > IDLE_AFTER_MS ? IDLE_MS : BUSY_MS);
    };
    async function ask() {
      if (asking || stopped) return;
      asking = true;
      try {
        const res = await fetch("/api/admin/changes", { cache: "no-store" });
        if (res.status === 403) stopped = true; // signed out
        if (res.ok) {
          const { version } = (await res.json()) as { version: number };
          if (known !== null && version !== known && !stopped) {
            router.refresh();
            window.dispatchEvent(new Event(CHANGED_EVENT));
          }
          known = version;
        }
      } catch {
        // Offline: try again at the next turn.
      } finally {
        asking = false;
        plan();
      }
    }
    const onTouch = () => {
      const wasIdle = Date.now() - lastTouch > IDLE_AFTER_MS;
      lastTouch = Date.now();
      if (wasIdle) void ask();
    };
    const onVisible = () => {
      if (document.hidden) return window.clearTimeout(timer);
      lastTouch = Date.now();
      void ask();
    };

    void ask();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    window.addEventListener("pointerdown", onTouch, { passive: true });
    window.addEventListener("keydown", onTouch);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
      window.removeEventListener("pointerdown", onTouch);
      window.removeEventListener("keydown", onTouch);
    };
  }, [router]);

  return null;
}
