"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/require-admin";
import { checkPlan, type SeasonPlan } from "@/lib/season";

export type SeasonResult = { ok: boolean; error?: string };

export async function saveSeasonPlan(input: SeasonPlan): Promise<SeasonResult> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  // Built field by field: what arrives here can be anything.
  const plan: SeasonPlan = {
    year: Number(input?.year),
    lebaran: String(input?.lebaran ?? ""),
    start: String(input?.start ?? ""),
    targets: (Array.isArray(input?.targets) ? input.targets.slice(0, 200) : []).map((t) => ({
      flavorId: String(t?.flavorId ?? ""),
      target: Number(t?.target),
      before: Number(t?.before),
    })),
  };
  try {
    const flavors = await prisma.flavor.findMany({ select: { id: true } });
    const error = checkPlan(plan, flavors.map((f) => f.id));
    if (error) return { ok: false, error };
    const data = {
      lebaran: new Date(`${plan.lebaran}T00:00:00Z`),
      start: new Date(`${plan.start}T00:00:00Z`),
      targets: plan.targets.filter((t) => t.target > 0 || t.before > 0),
    };
    await prisma.seasonPlan.upsert({ where: { year: plan.year }, create: { year: plan.year, ...data }, update: data });
    revalidatePath("/admin/season");
    return { ok: true };
  } catch (e) {
    console.error("[season]", e);
    return { ok: false, error: "Gagal menyimpan. Coba lagi." };
  }
}
