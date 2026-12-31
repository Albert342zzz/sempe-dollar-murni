// The one button style for the admin (and anything new). Use <Button> for
// buttons and buttonClass() for links or labels that should look like one.
//
// Sizes:
//   md (default) — action buttons (Simpan, Batal, + Tambah …). On phones (below
//                  `sm`) big and full width, easy for a thumb; from `sm` up the
//                  compact desktop size.
//   lg           — always big (screens that are phone-only, like the Nota form).
//   sm           — small buttons inside cards, rows and toolbars. Still a 44px
//                  touch target on phones, compact from `sm` up.
// Variants: primary (filled), secondary (outline), danger (filled red: confirm a
// delete), dangerOutline (red outline: the button that starts a delete), soft
// (tinted: a small extra action next to the main one). Never underlined text.
// A primary and a secondary of the same size are exactly the same height.
// Extra classes in `className` win over the defaults (tailwind-merge).

import type { ButtonHTMLAttributes } from "react";
import { twMerge } from "tailwind-merge";
import Spinner from "@/components/Spinner";

export type ButtonVariant = "primary" | "secondary" | "danger" | "dangerOutline" | "soft";
export type ButtonSize = "sm" | "md" | "lg";

const BASE =
  "inline-flex cursor-pointer items-center justify-center gap-2 text-center transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100";

const SIZE: Record<ButtonSize, string> = {
  lg: "min-h-14 w-full rounded-2xl border-2 px-5 text-lg font-semibold",
  md: "min-h-14 w-full rounded-2xl border-2 px-5 text-lg font-semibold sm:min-h-10 sm:w-auto sm:rounded-lg sm:border sm:px-4 sm:py-2 sm:text-sm sm:font-medium",
  sm: "min-h-11 rounded-xl border px-3 py-1.5 text-base font-medium sm:min-h-9 sm:rounded-lg sm:text-sm",
};

const VARIANT: Record<ButtonVariant, string> = {
  primary: "border-transparent bg-terracotta text-white shadow-sm hover:bg-brown",
  secondary: "border-brown/25 bg-cream-soft text-ink hover:bg-cream",
  danger: "border-transparent bg-red-600 text-white shadow-sm hover:bg-red-700",
  dangerOutline: "border-red-300 bg-white/60 text-red-700 hover:bg-red-50",
  soft: "border-transparent bg-terracotta/10 text-terracotta hover:bg-terracotta/20",
};

// A link inside a sentence: bold, coloured, with a small "›" instead of a line.
export const textLink = "font-semibold text-terracotta transition hover:text-brown after:ml-0.5 after:content-['›']";

export function buttonClass({
  variant = "primary",
  size = "md",
  full,
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; full?: boolean; className?: string } = {}): string {
  return twMerge(BASE, SIZE[size], VARIANT[variant], full && "w-full sm:w-full", className);
}

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  full?: boolean; // full width at every screen size
  loading?: boolean; // shows a spinner and blocks clicks
};

export default function Button({ variant, size, full, loading, className, type = "button", disabled, children, ...rest }: Props) {
  return (
    <button type={type} disabled={disabled || loading} className={buttonClass({ variant, size, full, className })} {...rest}>
      {loading && <Spinner className="h-5 w-5 shrink-0" />}
      {children}
    </button>
  );
}
