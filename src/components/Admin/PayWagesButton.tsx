"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { payWages } from "@/app/admin/attendance/actions";
import { formatRupiah } from "@/lib/flavors";
import Button from "@/components/Button";
import { useRequestKey } from "@/components/Admin/use-request-key";

// Pays the days worked from … to … that weren't paid yet; the money goes into
// the cash book on `date`.
export default function PayWagesButton({
  from,
  to,
  date,
  employeeIds,
  total,
  label,
  name,
  big,
}: {
  from: string;
  to: string;
  date: string;
  employeeIds: number[];
  total: number;
  label: string;
  name?: string;
  big?: boolean;
}) {
  const router = useRouter();
  const request = useRequestKey();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function pay() {
    if (!window.confirm(`Bayar upah ${name ?? "semua karyawan"} ${formatRupiah(total)}? Langsung tercatat di Buku Kas hari ini.`)) return;
    setError(null);
    start(async () => {
      try {
        const res = await payWages({ from, to, employeeIds, date, expected: total, requestKey: request.key() });
        if (res.ok) request.next();
        else setError(res.error ?? "Gagal menyimpan.");
        router.refresh();
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  return (
    <div className={big ? "" : "mt-2"}>
      <Button size={big ? "md" : "sm"} variant={big ? "primary" : "soft"} loading={pending} onClick={pay}>
        {label}
      </Button>
      {error && (
        <p role="alert" className="mt-2 rounded-xl bg-rose-50 p-3 text-base font-medium text-rose-800">
          {error}
        </p>
      )}
    </div>
  );
}
