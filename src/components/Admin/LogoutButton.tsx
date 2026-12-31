"use client";

// Sign out, after a "really?" question: on a phone the button is easy to hit
// by accident, and signing in again is a chore for older users.

import { useRef, useState } from "react";
import { FiLogOut } from "react-icons/fi";
import ConfirmDialog from "@/components/ConfirmDialog";
import { buttonClass } from "@/components/Button";

export default function LogoutButton({ variant = "big" }: { variant?: "icon" | "big" }) {
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // Signing out is a full page load of the logout route (it clears the cookie).
  const form = useRef<HTMLFormElement>(null);
  return (
    <>
      <form ref={form} action="/api/admin/logout" method="get" hidden />
      {variant === "icon" ? (
        <button
          type="button"
          onClick={() => setAsking(true)}
          aria-label="Keluar"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-2xl text-cream transition-colors hover:bg-cream/10 active:bg-cream/20"
        >
          <FiLogOut />
        </button>
      ) : (
        <button type="button" onClick={() => setAsking(true)} className={buttonClass({ variant: "dangerOutline", size: "lg", full: true })}>
          <FiLogOut /> Keluar
        </button>
      )}
      {asking && (
        <ConfirmDialog
          title="Keluar dari admin?"
          message="Untuk masuk lagi nanti perlu login ulang."
          confirmLabel="Ya, keluar"
          pending={leaving}
          onConfirm={() => {
            setLeaving(true);
            form.current?.submit();
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  );
}
