import type { ProductionPlan } from "@/lib/production-plan";
import { generateText } from "@/lib/ai/text";

// =============================================================================
// PRODUCTION PLAN NARRATIVE
// =============================================================================
// PRIVACY: only receives aggregate quantities (per flavor/size forecasts).
// No customer names or individual transactions. Safe to send to the AI provider (lib/ai/text.ts).
// =============================================================================

function summarize(p: ProductionPlan): string {
  const list = (items: ProductionPlan["byFlavor"], n = 8) =>
    items
      .slice(0, n)
      .map(
        (i) =>
          `- ${i.name}: siapkan ${i.recommended} pcs (bulan lalu ${i.lastMonth}, rata-rata ${i.average})`
      )
      .join("\n") || "- (tidak ada)";

  return `Rencana untuk: ${p.nextLabel}
Dasar: ${p.basis === "season" ? "pola musim Lebaran tahun-tahun sebelumnya" : p.basis === "trend" ? `tren ${p.monthCount} bulan` : "1 bulan data"}
Total disarankan: ${p.totalRecommended} pcs (bulan lalu ${p.totalLastMonth} pcs)${p.outlook.length > 1 ? `\nBulan berikutnya: ${p.outlook.slice(1).map((o) => `${o.label} ${o.qty} pcs`).join(", ")}` : ""}

Per rasa:
${list(p.byFlavor)}

Per ukuran:
${list(p.bySize)}`;
}

// Template narrative (no AI) — always available as a fallback.
export function templateProductionInsight(p: ProductionPlan): string {
  if (p.monthCount === 0 || !p.nextLabel) {
    return "Belum ada data penjualan untuk menyusun rencana produksi.";
  }
  const parts: string[] = [
    `Untuk ${p.nextLabel}, siapkan sekitar ${p.totalRecommended} pcs total` +
      (p.totalLastMonth > 0 ? ` (bulan lalu ${p.totalLastMonth} pcs).` : "."),
  ];
  const topF = p.byFlavor[0];
  if (topF) parts.push(`Rasa prioritas: ${topF.name} (~${topF.recommended} pcs).`);
  const topS = p.bySize[0];
  if (topS) parts.push(`Ukuran paling banyak: ${topS.name} (~${topS.recommended} pcs).`);
  if (p.basis === "single-month") {
    parts.push("Baru ada 1 bulan data, jadi angka ini mengikuti bulan terakhir — akan makin akurat seiring bertambahnya laporan.");
  }
  return parts.join(" ");
}

// AI narrative (falls back to the template on error or when disabled).
export async function buildProductionInsight(p: ProductionPlan): Promise<string> {
  if (p.monthCount === 0) return templateProductionInsight(p);

  try {
    const prompt = `Kamu perencana produksi untuk UMKM keripik Sempe Dollar Murni. Berdasarkan ANGKA prakiraan kuantitas berikut, tulis rekomendasi produksi singkat dalam Bahasa Indonesia (3-5 kalimat, praktis untuk pemilik usaha). Sebutkan fokus rasa & ukuran prioritas, ingatkan soal bahan/stok bila relevan, dan beri 1 saran actionable. Jangan mengarang angka di luar data.

DATA (satuan pcs):
${summarize(p)}`;

    const text = await generateText("insight", { prompt });
    return text && text.length > 0 ? text : templateProductionInsight(p);
  } catch (err) {
    console.error("Production insight AI error:", err);
    return templateProductionInsight(p);
  }
}
