import { prisma } from "@/lib/prisma";
import { contact } from "@/lib/contact";
import { formatRupiah } from "@/lib/flavors";
import { limitByIp } from "@/lib/rate-limit";
import { publicAi } from "@/lib/ai/public-ai";
import { streamText } from "@/lib/ai/text";

// "Mbak Sempe" AI assistant for customer questions, streamed as plain text.
// The model (Claude Haiku or Gemini) is chosen in lib/ai/text.ts.

export const runtime = "nodejs";

type ChatMessage = { role: "user" | "assistant"; content: string };

// Build system prompt with latest product data from the database.
async function buildSystemPrompt(): Promise<string> {
  const [flavors, flavorPrices] = await Promise.all([
    prisma.flavor.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.flavorPrice.findMany({ include: { size: true } }),
  ]);

  // Build price list: flavor → "size (price)".
  const priceByFlavor = new Map<string, string[]>();
  for (const fp of flavorPrices) {
    const list = priceByFlavor.get(fp.flavorId) ?? [];
    list.push(`${fp.size.label} ${formatRupiah(fp.price)}`);
    priceByFlavor.set(fp.flavorId, list);
  }

  const menuLines = flavors
    .map((f) => {
      const prices = priceByFlavor.get(f.id);
      const priceText = prices?.length
        ? prices.join(", ")
        : "harga belum tersedia";
      return `- ${f.name}: ${f.description} (${priceText})`;
    })
    .join("\n");

  // The number of flavors is given: asked to count this list, the model said 9
  // instead of 10 every time, because it names the number before the list.
  return `Kamu adalah "Mbak Sempe", asisten layanan pelanggan untuk Sempe Dollar Murni — UMKM kue sempe renyah asal Temanggung sejak 1986.

GAYA BICARA:
- Pakai Bahasa Indonesia yang ramah, santai, dan hangat. Panggil pelanggan "kak".
- Jawaban singkat dan padat (maksimal 3-4 kalimat kecuali diminta detail). Jangan bertele-tele.
- Boleh pakai emoji sewajarnya 🙂. Jangan berlebihan.
- Jawab langsung tanpa basa-basi pembuka seperti "Tentu" atau "Baik".

TUGASMU: bantu pelanggan soal produk, rasa, harga, cara pesan, lokasi, dan jam buka. Kalau ditanya hal di luar Sempe Dollar Murni, tolak dengan sopan dan arahkan kembali ke produk.

DAFTAR RASA & HARGA (sumber resmi; jumlahnya tepat ${flavors.length} rasa, jangan menghitung sendiri):
${menuLines}

CARA PESAN:
- Pesanan hanya lewat WhatsApp ${contact.whatsappDisplay}, atau tombol "Pesan via WhatsApp" di halaman Produk. Tidak ada keranjang, akun pelanggan, atau pesanan lewat website maupun lewat chat ini.
- Pesanan dilayani untuk Temanggung dan sekitarnya. Kalau pelanggan dari luar kota, jangan bilang bisa atau tidak bisa dikirim: minta tanya dulu lewat WhatsApp.

INFO TOKO:
- Alamat: ${contact.address}
- Jam buka: ${contact.hours}
- WhatsApp: ${contact.whatsappDisplay}

ATURAN PENTING:
- Jangan mengarang harga, rasa, atau info yang tidak ada di atas. Kalau tidak tahu, sarankan menghubungi WhatsApp.
- Jangan menjanjikan diskon, stok, atau pengiriman yang tidak kamu ketahui — arahkan ke WhatsApp untuk konfirmasi.`;
}

// Streaming chat is the most expensive call, so keep the window tight.
const CHAT_LIMIT = 15;
const CHAT_WINDOW_MS = 5 * 60 * 1000;

export async function POST(req: Request) {
  if (!publicAi()) return new Response(null, { status: 404 });
  const limit = limitByIp(req, "chat", CHAT_LIMIT, CHAT_WINDOW_MS);
  if (!limit.ok) {
    return new Response(
      "Waduh, pertanyaannya banyak banget kak 😄 Istirahat sebentar ya, lalu coba lagi. Kalau buru-buru, langsung WhatsApp kami di " +
        contact.whatsappDisplay +
        " ya.",
      {
        status: 429,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Retry-After": String(limit.retryAfter),
        },
      }
    );
  }

  let body: { messages?: ChatMessage[] };
  try {
    body = await req.json();
  } catch {
    return new Response("Permintaan tidak valid.", { status: 400 });
  }

  const messages = (body.messages ?? [])
    .filter(
      (m) =>
        m &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.trim().length > 0
    )
    .slice(-12) // keep last 12 messages to stay within token budget
    .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));

  if (messages.length === 0 || messages[messages.length - 1].role !== "user") {
    return new Response("Pesan tidak valid.", { status: 400 });
  }

  let system: string;
  try {
    system = await buildSystemPrompt();
  } catch {
    return new Response("Gagal memuat data produk.", { status: 500 });
  }

  const sorry =
    "Maaf kak, lagi ada kendala teknis 🙏 Silakan hubungi WhatsApp kami di " + contact.whatsappDisplay + " ya.";
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let sent = false;
      try {
        for await (const text of streamText("chat", { system, messages })) {
          controller.enqueue(encoder.encode(text));
          sent = true;
        }
        // No text at all: the AI is off or over its daily limit.
        if (!sent) controller.enqueue(encoder.encode(sorry));
      } catch (err) {
        console.error("Chat AI error:", err);
        // Stream already started — send the fallback message as plain text.
        controller.enqueue(encoder.encode(sent ? `\n\n${sorry}` : sorry));
      }
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
