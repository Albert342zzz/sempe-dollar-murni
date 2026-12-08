"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FiCreditCard, FiEdit3, FiUsers } from "react-icons/fi";

const TABS = [
  { href: "/admin/sales", label: "Nota", icon: FiEdit3 },
  { href: "/admin/sales/piutang", label: "Piutang & saldo awal", short: "Piutang", icon: FiCreditCard },
  { href: "/admin/sales/toko", label: "Daftar toko", short: "Toko", icon: FiUsers },
];

// Sub-navigation of the sales section.
export default function SalesTabs() {
  const path = usePathname();
  return (
    <nav aria-label="Menu penjualan" className="mb-6 flex gap-1 overflow-x-auto rounded-xl border border-brown/15 bg-cream p-1">
      {TABS.map((t) => {
        const active = path === t.href;
        const Icon = t.icon;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-10 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition ${
              active ? "bg-ink text-cream" : "text-ink/70 hover:bg-cream-soft hover:text-ink"
            }`}
          >
            <Icon className="shrink-0" />
            {t.short ? (
              <>
                <span className="sm:hidden">{t.short}</span>
                <span className="hidden sm:inline">{t.label}</span>
              </>
            ) : (
              t.label
            )}
          </Link>
        );
      })}
    </nav>
  );
}
