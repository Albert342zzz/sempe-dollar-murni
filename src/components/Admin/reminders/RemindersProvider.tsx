"use client";

// Keeps the admin's reminders (the red dots) fresh: fetched shortly after the
// first page and every page change (once the page itself had its turn), when
// the tab gets focus again, and every few minutes. So after filling in the
// attendance, the dot is gone by the next page.

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { Reminder } from "@/lib/reminders";
import { CHANGED_EVENT } from "@/components/Admin/LiveRefresh";

type Ctx = {
  reminders: Reminder[];
  skip: (r: Reminder) => Promise<void>;
};

const RemindersContext = createContext<Ctx>({ reminders: [], skip: async () => {} });

export const useReminders = () => useContext(RemindersContext);

const REFRESH_MS = 2 * 60 * 1000;
const AFTER_PAGE_MS = 700; // let the page's own data go first

// The current list, or null when it couldn't be fetched (keep the last one).
async function fetchReminders(): Promise<Reminder[] | null> {
  try {
    const res = await fetch("/api/admin/reminders", { cache: "no-store" });
    return res.ok ? ((await res.json()).reminders ?? []) : null;
  } catch {
    return null;
  }
}

export default function RemindersProvider({ children }: { children: React.ReactNode }) {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const pathname = usePathname();

  const refresh = useCallback(async () => {
    const list = await fetchReminders();
    if (list) setReminders(list);
  }, []);

  // After every page change (e.g. back from filling in the attendance).
  useEffect(() => {
    let current = true;
    const timer = window.setTimeout(async () => {
      const list = await fetchReminders();
      if (current && list) setReminders(list);
    }, AFTER_PAGE_MS);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [pathname]);

  useEffect(() => {
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    window.addEventListener(CHANGED_EVENT, onFocus);
    const timer = window.setInterval(onFocus, REFRESH_MS);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(CHANGED_EVENT, onFocus);
      window.clearInterval(timer);
    };
  }, [refresh]);

  const skip = useCallback(async (r: Reminder) => {
    if (!r.date) return;
    // Hide it at once; the server's answer is the new list.
    setReminders((list) => list.filter((x) => x !== r));
    try {
      const res = await fetch("/api/admin/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: r.key, date: r.date }),
      });
      if (res.ok) setReminders((await res.json()).reminders ?? []);
    } catch {
      void refresh();
    }
  }, [refresh]);

  return <RemindersContext.Provider value={{ reminders, skip }}>{children}</RemindersContext.Provider>;
}

// The small red dot. `ring` gives it an outline in the color behind it.
export function ReminderDot({ className = "", ring = "ring-cream-soft" }: { className?: string; ring?: string }) {
  return <span aria-hidden className={`block h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ${ring} ${className}`} />;
}
