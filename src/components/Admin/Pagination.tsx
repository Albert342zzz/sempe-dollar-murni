"use client";

import { buttonClass } from "@/components/Button";

type Props = {
  page: number;
  pageCount: number;
  pageSize: number;
  total: number;
  onPage: (p: number) => void;
  onPageSize: (s: number) => void;
};

const SIZES = [5, 10];

export default function Pagination({
  page,
  pageCount,
  pageSize,
  total,
  onPage,
  onPageSize,
}: Props) {
  if (total === 0) return null;

  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
      <div className="flex items-center gap-2 text-ink/60">
        <span>Tampilkan</span>
        {SIZES.map((s) => (
          <button
            key={s}
            onClick={() => onPageSize(s)}
            className={`rounded-lg px-2.5 py-1 transition max-md:min-h-11 max-md:min-w-11 ${
              pageSize === s
                ? "bg-ink text-cream"
                : "border border-brown/20 hover:bg-cream-soft"
            }`}
          >
            {s}
          </button>
        ))}
        <span className="ml-1 text-ink/50">
          · {from}–{to} dari {total}
        </span>
      </div>

      <div className="flex items-center gap-2 max-md:w-full max-md:justify-between">
        <button
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          className={buttonClass({ variant: "secondary", size: "sm" })}
        >
          Sebelumnya
        </button>
        <span className="text-ink/60">
          Hal {page}/{pageCount}
        </span>
        <button
          onClick={() => onPage(page + 1)}
          disabled={page >= pageCount}
          className={buttonClass({ variant: "secondary", size: "sm" })}
        >
          Berikutnya
        </button>
      </div>
    </div>
  );
}
