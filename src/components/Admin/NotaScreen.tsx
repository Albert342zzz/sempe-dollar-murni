"use client";

// Decides when the phone's nota screen starts over: another month, or a new
// tap on "Catat" (?baru=<token>). NotaMobile drops ?baru= from the address once
// the form is open, so after saving, the refreshed page comes without a token.
// That must not start the screen over, or "Nota tersimpan" is gone at once.

import { useState, type ComponentProps } from "react";
import NotaMobile from "@/components/Admin/NotaMobile";

type Screen = { month: string; token: string };

export function nextScreen(shown: Screen, page: Screen): Screen {
  if (page.month !== shown.month) return page;
  return page.token && page.token !== shown.token ? page : shown;
}

export default function NotaScreen({ token, ...props }: { token: string } & Omit<ComponentProps<typeof NotaMobile>, "startNew">) {
  const page = { month: `${props.year}-${props.month}`, token };
  const [shown, setShown] = useState<Screen>(page);
  const screen = nextScreen(shown, page);
  if (screen !== shown) setShown(screen);
  return <NotaMobile {...props} key={`${screen.month}-${screen.token}`} startNew={!!screen.token} />;
}
