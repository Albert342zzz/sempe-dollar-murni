"use client";

import { useState } from "react";
import { newRequestKey } from "@/lib/request-key";

// One key per entry, the same for every try, so "Coba lagi" never saves twice
// (lib/save-once.ts). Call next() when the form starts on another entry.
export function useRequestKey(continued?: string) {
  const [request] = useState(() => {
    let key = continued;
    return {
      key: () => (key ??= newRequestKey()),
      next: () => {
        key = undefined;
      },
    };
  });
  return request;
}
