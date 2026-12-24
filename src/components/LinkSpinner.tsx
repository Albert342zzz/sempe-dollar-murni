"use client";

// Inside a <Link>: shows a spinner in place of `children` (an icon) from the
// tap until the new page shows, so a slow connection never feels stuck.

import type { ReactNode } from "react";
import { useLinkStatus } from "next/link";
import Spinner from "@/components/Spinner";

export default function LinkSpinner({ children, className = "h-[1em] w-[1em]" }: { children?: ReactNode; className?: string }) {
  const { pending } = useLinkStatus();
  return pending ? <Spinner className={className} /> : <>{children}</>;
}
