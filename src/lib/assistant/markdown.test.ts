import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown } from "@/lib/assistant/markdown";
import { stepLabels } from "@/lib/assistant/step-labels";
import { cleanHistory } from "@/lib/assistant/agent";

describe("parseInline", () => {
  it("reads bold, italic and code, and leaves snake_case alone", () => {
    expect(parseInline("Total **Rp 1.000** dari *Nov*, tool `get_sales_summary` get_sales")).toEqual([
      { text: "Total " },
      { text: "Rp 1.000", bold: true },
      { text: " dari " },
      { text: "Nov", italic: true },
      { text: ", tool " },
      { text: "get_sales_summary", code: true },
      { text: " get_sales" },
    ]);
  });
});

describe("parseMarkdown", () => {
  it("reads a typical model answer", () => {
    const md = [
      "### Perbandingan Penjualan",
      "* **Total:** ",
      "  * November: **Rp 65.314.000**",
      "  * Desember: Rp 17.206.000",
      "",
      "---",
      "1. Wijen",
      "2) Pisang",
      "Paragraf akhir",
      "baris kedua",
    ].join("\n");
    const blocks = parseMarkdown(md);
    expect(blocks.map((b) => b.type)).toEqual(["heading", "list", "hr", "list", "p"]);
    const list = blocks[1];
    if (list.type !== "list") throw new Error();
    expect(list.items.map((i) => i.depth)).toEqual([0, 1, 1]);
    const ordered = blocks[3];
    if (ordered.type !== "list") throw new Error();
    expect(ordered.items.map((i) => i.marker)).toEqual(["1.", "2."]);
    expect(blocks[4]).toEqual({ type: "p", inlines: [{ text: "Paragraf akhir\nbaris kedua" }] });
  });

  it("turns tables into plain rows and keeps HTML as text", () => {
    const blocks = parseMarkdown("| Bulan | Total |\n|---|---|\n| Nov | 10 |\n\n<script>x</script>");
    expect(blocks[0]).toEqual({ type: "pre", text: "| Bulan | Total |\n| Nov | 10 |" });
    expect(blocks[1]).toEqual({ type: "p", inlines: [{ text: "<script>x</script>" }] });
  });
});

describe("stepLabels", () => {
  it("names the data that was checked and merges retries", () => {
    expect(
      stepLabels([
        { tool: "get_sales_summary", input: { year: 2026, month: 11 }, ok: false },
        { tool: "get_sales_summary", input: { year: 2026, month: 11 }, ok: true },
        { tool: "get_sales_summary", input: { year: 2026 }, ok: true },
      ]),
    ).toEqual([
      { label: "Penjualan November 2026", ok: true },
      { label: "Penjualan tahun 2026", ok: true },
    ]);
  });
});

describe("cleanHistory", () => {
  it("keeps the last turns, starting with a question", () => {
    const turns = Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", text: `t${i}` }) as const);
    const h = cleanHistory([{ role: "assistant", text: "halo" }, ...turns]);
    expect(h[0].role).toBe("user");
    expect(h.length).toBeLessThanOrEqual(10);
    expect(h[h.length - 1].text).toBe("t11");
  });
});
