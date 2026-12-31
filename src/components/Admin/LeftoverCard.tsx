"use client";

// "Sisa belum dikemas": what is kept per flavor until there is enough to pack.

import { useState, useTransition } from "react";
import { FiPackage, FiSave, FiSliders } from "react-icons/fi";
import { adjustLeftover } from "@/app/admin/stock/actions";
import { KgInput } from "@/components/Admin/PackInputs";
import { useRequestKey } from "@/components/Admin/use-request-key";
import { buttonClass } from "@/components/Button";
import Select from "@/components/Select";
import Spinner from "@/components/Spinner";
import { formatQty } from "@/lib/materials";
import { parseKg } from "@/lib/packing";

export default function LeftoverCard({
  flavors,
  leftover,
  onPack,
  onDone,
}: {
  flavors: { id: string; name: string }[];
  leftover: Record<string, number>;
  onPack: (flavorId: string) => void;
  onDone: () => void;
}) {
  const kept = flavors.filter((f) => leftover[f.id]);
  const [open, setOpen] = useState(false);
  const [flavorId, setFlavorId] = useState(kept[0]?.id ?? flavors[0]?.id ?? "");
  const [actual, setActual] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const request = useRequestKey();
  const kg = actual.trim() ? parseKg(actual) : null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (kg === null || pending) return;
    setError(null);
    start(async () => {
      try {
        const res = await adjustLeftover(flavorId, kg, request.key());
        if (!res.ok) return setError(res.error ?? "Gagal menyimpan.");
        request.next();
        setOpen(false);
        setActual("");
        onDone();
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  return (
    <section className="admin-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-ink max-md:text-lg">Sisa belum dikemas</h2>
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className={buttonClass({ variant: "secondary", size: "sm" })}>
          <FiSliders /> Cocokkan sisa
        </button>
      </div>
      {kept.length === 0 ? (
        <p className="mt-2 text-base text-ink/60 md:text-sm">Tidak ada sisa yang disimpan.</p>
      ) : (
        <ul className="mt-2 divide-y divide-brown/10">
          {kept.map((f) => (
            <li key={f.id} className="flex min-h-14 items-center gap-3 py-2 md:min-h-11">
              <span className="min-w-0 flex-1 text-base text-ink md:text-sm">{f.name}</span>
              <span className={`text-lg font-semibold tabular-nums md:text-sm ${leftover[f.id] < 0 ? "text-red-600" : "text-ink"}`}>{formatQty(leftover[f.id])} kg</span>
              {leftover[f.id] > 0 && (
                <button type="button" onClick={() => onPack(f.id)} aria-label={`Kemas sisa ${f.name}`} className={buttonClass({ variant: "secondary", size: "sm" })}>
                  <FiPackage /> Kemas
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {open && (
        <form onSubmit={submit} className="mt-3 space-y-3 border-t border-brown/10 pt-3">
          <p className="text-base text-ink/70 md:text-sm">Timbang sisa yang benar-benar ada, lalu isi di sini. Isi 0 kalau sudah habis.</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-xl">
            <div className="min-w-0">
              <span className="mb-1 block text-sm font-medium text-ink/70 md:text-xs">Rasa</span>
              <Select label="Rasa" value={flavorId} onChange={setFlavorId} options={flavors.map((f) => ({ value: f.id, label: f.name }))} />
            </div>
            <KgInput label="Sisa yang ada (kg)" value={actual} onChange={setActual} />
          </div>
          <button type="submit" disabled={pending || kg === null} className={buttonClass()}>
            {pending ? <Spinner className="h-4 w-4" /> : <FiSave />} Simpan
          </button>
          {error && <p className="text-base text-terracotta md:text-sm">{error}</p>}
        </form>
      )}
    </section>
  );
}
