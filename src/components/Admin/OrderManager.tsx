"use client";

import { useState, useTransition } from "react";
import { updateOrderStatus } from "@/app/admin/orders/actions";
import { formatRupiah } from "@/lib/flavors";
import Pagination from "./Pagination";
import Spinner from "@/components/Spinner";
import { PILL_ROW, pillClass } from "@/components/Admin/ui/pills";

type Status = "BARU" | "DIPROSES" | "SELESAI" | "DIBATALKAN";

type Order = {
  id: number;
  customerName: string;
  phone: string;
  status: Status;
  total: number;
  createdAt: string;
  items: { flavorName: string; sizeLabel: string; qty: number }[];
};

const STATUSES: Status[] = ["BARU", "DIPROSES", "SELESAI", "DIBATALKAN"];
const statusLabel: Record<Status, string> = {
  BARU: "Baru",
  DIPROSES: "Diproses",
  SELESAI: "Selesai",
  DIBATALKAN: "Dibatalkan",
};
const activeStyle: Record<Status, string> = {
  BARU: "bg-terracotta text-white",
  DIPROSES: "bg-gold text-ink",
  SELESAI: "bg-olive text-white",
  DIBATALKAN: "bg-red-500 text-white",
};

const tanggalFmt = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

function OrderRow({ order }: { order: Order }) {
  const [pending, start] = useTransition();
  const [target, setTarget] = useState<Status | null>(null); // the status being saved

  function changeStatus(status: Status) {
    if (status === order.status) return;
    setTarget(status);
    start(async () => {
      await updateOrderStatus(order.id, status);
    });
  }

  return (
    <div className="admin-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2">
            <span className="font-semibold text-ink">#{order.id}</span>
            <span className="text-xs text-ink/50">
              {tanggalFmt.format(new Date(order.createdAt))}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-ink/80 max-md:text-base max-md:font-medium">
            {order.customerName}{" "}
            <span className="text-ink/40">· {order.phone}</span>
          </p>
          <p className="mt-1 text-sm text-ink/60">
            {order.items
              .map((i) => `${i.flavorName} (${i.sizeLabel}) ×${i.qty}`)
              .join(", ")}
          </p>
        </div>

        <div className="text-right">
          <p className="font-semibold text-ink max-md:text-lg">{formatRupiah(order.total)}</p>
        </div>
      </div>

      <div className="mt-3 border-t border-brown/10 pt-3 sm:flex sm:items-center sm:gap-2">
        <div className="mb-2 flex items-center justify-between sm:mb-0">
          <span className="text-xs text-ink/50">Status:</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:gap-1">
          {STATUSES.map((s) => {
            const isCurrent = s === order.status;
            return (
              <button
                key={s}
                onClick={() => changeStatus(s)}
                disabled={pending || isCurrent}
                className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition max-md:min-h-11 max-md:text-base sm:py-1 ${
                  isCurrent
                    ? activeStyle[s]
                    : "border border-brown/20 text-ink/50 hover:bg-cream-soft disabled:opacity-60"
                }`}
              >
                {pending && target === s && <Spinner className="h-4 w-4 md:h-3 md:w-3" />}
                {statusLabel[s]}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function OrderManager({ orders }: { orders: Order[] }) {
  const [filter, setFilter] = useState<"ALL" | Status>("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  const counts = {
    ALL: orders.length,
    BARU: orders.filter((o) => o.status === "BARU").length,
    DIPROSES: orders.filter((o) => o.status === "DIPROSES").length,
    SELESAI: orders.filter((o) => o.status === "SELESAI").length,
    DIBATALKAN: orders.filter((o) => o.status === "DIBATALKAN").length,
  };

  const filtered =
    filter === "ALL" ? orders : orders.filter((o) => o.status === filter);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pageCount);
  const pageItems = filtered.slice(
    (current - 1) * pageSize,
    current * pageSize
  );

  const tabs: { key: "ALL" | Status; label: string }[] = [
    { key: "ALL", label: "Semua" },
    { key: "BARU", label: "Baru" },
    { key: "DIPROSES", label: "Diproses" },
    { key: "SELESAI", label: "Selesai" },
    { key: "DIBATALKAN", label: "Dibatalkan" },
  ];

  function changeFilter(key: "ALL" | Status) {
    setFilter(key);
    setPage(1);
  }

  return (
    <div>
      {/* Filter */}
      <div className={`mb-5 ${PILL_ROW}`}>
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => changeFilter(t.key)}
            aria-pressed={filter === t.key}
            className={`${pillClass(filter === t.key)} ${filter === t.key ? "md:border-ink md:bg-ink md:text-cream" : ""}`}
          >
            {t.label} ({counts[t.key]})
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="admin-card p-10 text-center text-sm text-ink/50">
          Tidak ada pesanan pada kategori ini.
        </div>
      ) : (
        <>
          <div className="space-y-3">
            {pageItems.map((o) => (
              <OrderRow key={o.id} order={o} />
            ))}
          </div>
          <Pagination
            page={current}
            pageCount={pageCount}
            pageSize={pageSize}
            total={filtered.length}
            onPage={setPage}
            onPageSize={(s) => {
              setPageSize(s);
              setPage(1);
            }}
          />
        </>
      )}
    </div>
  );
}
