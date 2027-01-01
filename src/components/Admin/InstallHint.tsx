"use client";

// How to put the admin on the phone's home screen (it is installable, see
// lib/pwa-app.ts). Hidden once it runs installed.

import { useSyncExternalStore } from "react";
import { FiSmartphone } from "react-icons/fi";

// Installed to the home screen already? (Checked in the browser only; the
// server render assumes yes, so the hint never flashes for installed users.)
const standaloneQuery = "(display-mode: standalone)";
function subscribeStandalone(onChange: () => void) {
  const mq = window.matchMedia(standaloneQuery);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
const isStandalone = () =>
  window.matchMedia(standaloneQuery).matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const noSubscribe = () => () => {};
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export default function InstallHint({ appName }: { appName: string }) {
  const installed = useSyncExternalStore(subscribeStandalone, isStandalone, () => true);
  const ios = useSyncExternalStore(noSubscribe, isIos, () => false);
  if (installed) return null;
  return (
    <section className="flex gap-3 rounded-2xl border border-olive/25 bg-olive/10 p-4">
      <FiSmartphone className="mt-0.5 shrink-0 text-2xl text-olive" />
      <div className="space-y-1 text-base text-ink">
        <p className="font-semibold">Pasang di layar HP</p>
        <p className="text-ink/80">
          {ios
            ? "Di Safari, ketuk tombol Bagikan (kotak dengan panah ke atas), lalu pilih “Tambahkan ke Layar Utama”."
            : "Ketuk menu browser (titik tiga ⋮ di pojok), lalu pilih “Instal aplikasi” atau “Tambahkan ke layar utama”."}{" "}
          Setelah itu admin bisa dibuka langsung dari ikon “{appName}”.
        </p>
      </div>
    </section>
  );
}
