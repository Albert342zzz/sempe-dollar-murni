import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { isAdmin } from "@/lib/require-admin";
import { loadInvoice } from "@/lib/invoice-data";
import { PAGE, invoiceFileName, paginate } from "@/lib/invoice";
import InvoiceImage from "@/components/Admin/invoice/InvoiceImage";

export const runtime = "nodejs";

// Plus Jakarta Sans (OFL, see src/assets/fonts/plus-jakarta-sans/OFL.txt).
// The fonts and the logo don't depend on the request, so they are read once.
const FONT_DIR = join(process.cwd(), "src/assets/fonts/plus-jakarta-sans");
const fonts = Promise.all(
  ([400, 600, 800] as const).map(async (weight) => ({
    name: "Jakarta",
    data: await readFile(join(FONT_DIR, `PlusJakartaSans-${weight}.woff`)),
    weight,
    style: "normal" as const,
  })),
);

const logo = readFile(join(process.cwd(), "public/images/logo/dollar-wijen-murni.svg")).then(
  (svg) => `data:image/svg+xml;base64,${svg.toString("base64")}`,
);

// GET /api/admin/sales/invoice/123?page=1 -> one A4 page of the receipt's
// invoice as a PNG. The X-Invoice-Pages header tells how many pages there are.
export async function GET(req: Request, ctx: RouteContext<"/api/admin/sales/invoice/[id]">) {
  if (!(await isAdmin())) return new Response("Tidak diizinkan.", { status: 403 });

  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response("Nota tidak valid.", { status: 400 });

  const data = await loadInvoice(id);
  if (!data) return new Response("Nota tidak ditemukan.", { status: 404 });

  const pages = paginate(data);
  const n = Number(new URL(req.url).searchParams.get("page") ?? 1);
  const page = pages[n - 1];
  if (!Number.isInteger(n) || !page) return new Response("Halaman tidak ada.", { status: 404 });

  try {
    return new ImageResponse(<InvoiceImage data={data} page={page} logo={await logo} />, {
      ...PAGE,
      fonts: await fonts,
      headers: {
        // Payment status changes, so never serve an old picture.
        "Cache-Control": "private, no-store",
        "Content-Disposition": `inline; filename="${invoiceFileName(data, page.page, page.count)}"`,
        "X-Invoice-Pages": String(page.count),
      },
    });
  } catch (err) {
    console.error("[invoice] render failed", err);
    return new Response("Gagal membuat invoice.", { status: 500 });
  }
}
