"use client";

// The button that opens the season's targets, and the form behind it.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FiEdit3, FiTarget } from "react-icons/fi";
import { saveSeasonPlan } from "@/app/admin/season/actions";
import { Footer, inputClass } from "@/components/Admin/MaterialForms";
import Button from "@/components/Button";
import DatePicker from "@/components/DatePicker";
import Modal from "@/components/Modal";
import type { SeasonPlan } from "@/lib/season";

type Props = { plan: SeasonPlan; flavors: { id: string; name: string }[]; isNew?: boolean };

const show = (n: number | undefined) => (n ? String(n).replace(".", ",") : "");
const read = (s: string | undefined) => (s?.trim() ? Number(s.trim().replace(",", ".")) : 0);

export default function SeasonPlanForm({ plan, flavors, isNew = false }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={isNew ? "primary" : "secondary"} onClick={() => setOpen(true)}>
        {isNew ? <FiTarget /> : <FiEdit3 />} {isNew ? "Buat Target" : "Ubah Target"}
      </Button>
      {open && <PlanModal plan={plan} flavors={flavors} onClose={() => setOpen(false)} />}
    </>
  );
}

function PlanModal({ plan, flavors, onClose }: Props & { onClose: () => void }) {
  const router = useRouter();
  const [lebaran, setLebaran] = useState(plan.lebaran);
  const [start, setStart] = useState(plan.start);
  const [target, setTarget] = useState<Record<string, string>>(() => Object.fromEntries(plan.targets.map((t) => [t.flavorId, show(t.target)])));
  const [before, setBefore] = useState<Record<string, string>>(() => Object.fromEntries(plan.targets.map((t) => [t.flavorId, show(t.before)])));
  const [error, setError] = useState<string | null>(null);
  const [pending, run] = useTransition();
  const total = flavors.reduce((s, f) => s + (read(target[f.id]) || 0), 0);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    run(async () => {
      try {
        const res = await saveSeasonPlan({
          year: plan.year,
          lebaran,
          start,
          targets: flavors.map((f) => ({ flavorId: f.id, target: read(target[f.id]), before: read(before[f.id]) })),
        });
        if (!res.ok) return setError(res.error ?? "Gagal menyimpan.");
        router.refresh();
        onClose();
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  const box = (name: string, what: string, values: Record<string, string>, set: typeof setTarget, id: string) => (
    <input
      aria-label={`${what} ${name}`}
      inputMode="decimal"
      placeholder="0"
      value={values[id] ?? ""}
      onChange={(e) => set((v) => ({ ...v, [id]: e.target.value }))}
      disabled={pending}
      className={`${inputClass} text-center`}
    />
  );

  return (
    <Modal title={`Target Lebaran ${plan.year}`} icon={<FiTarget />} onClose={onClose} dismissable={!pending}>
      <form onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <span className="mb-1.5 block text-sm font-medium text-ink">Mulai produksi</span>
            <DatePicker label="Mulai produksi" value={start} onChange={setStart} max={lebaran} minYear={plan.year - 1} maxYear={plan.year} />
          </div>
          <div>
            <span className="mb-1.5 block text-sm font-medium text-ink">Lebaran</span>
            <DatePicker label="Tanggal Lebaran" value={lebaran} onChange={setLebaran} max={`${plan.year}-12-31`} minYear={plan.year} maxYear={plan.year} />
          </div>
        </div>
        <p className="mt-4 text-base text-ink/70 md:text-sm">
          Isi jumlah resep. <b>Sudah jadi</b> hanya untuk yang dibuat sebelum dicatat di web ini.
        </p>
        <div className="mt-3 grid grid-cols-[1fr_5.5rem_5.5rem] items-center gap-2">
          <span />
          <span className="text-center text-sm font-medium text-ink/70">Target</span>
          <span className="text-center text-sm font-medium text-ink/70">Sudah jadi</span>
          {flavors.map((f) => (
            <div key={f.id} className="contents">
              <span className="min-w-0 text-base font-medium [overflow-wrap:anywhere] text-ink">{f.name}</span>
              {box(f.name, "Target", target, setTarget, f.id)}
              {box(f.name, "Sudah jadi", before, setBefore, f.id)}
            </div>
          ))}
        </div>
        <p className="mt-3 text-right text-base font-semibold text-ink">Total target {total.toLocaleString("id-ID")} resep</p>
        <Footer pending={pending} error={error} onClose={onClose} />
      </form>
    </Modal>
  );
}
