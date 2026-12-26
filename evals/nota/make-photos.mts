// Draws the made-up notas as photos: handwriting fonts with an unsteady hand,
// then tilt, blur, shadow, noise and JPEG, like a phone camera.
//
//   npx tsx evals/nota/make-photos.mts
//
// The photos are committed, because the fonts only exist on Windows and a new
// drawing would make older scores incomparable. Rerun only for new notas.
import { existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { notas, type Nota } from "./notas";

const dir = fileURLToPath(new URL("./photos/", import.meta.url));
mkdirSync(dir, { recursive: true });
const INK = { blue: "#1c2f86", black: "#1d1d22", red: "#a8201f", pencil: "#77757a" };
const SCALE: Record<string, number> = { Mistral: 1.12, "Freestyle Script": 1.3, "Ink Free": 1.05, "Lucida Handwriting": 0.72, "Segoe Script": 0.84, "Segoe Print": 0.82, "Comic Sans MS": 0.82 };
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

function draw(n: Nota, seed: number): string {
  let s = seed * 7919 + 13;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
  const { look } = n;
  const ink = INK[look.ink ?? "blue"];
  const size = 44 * (SCALE[look.font] ?? 1);
  const hand = (text: string, x: number, y: number, k = 1) => {
    // Each letter a little up or down, each word a little crooked.
    const dy = [...text].map(() => (rnd() * 5).toFixed(1));
    const rel = dy.map((v, i) => (i ? (Number(v) - Number(dy[i - 1])).toFixed(1) : v)).join(" ");
    return `<text x="${x + rnd() * 10}" y="${y + rnd() * 8}" dy="${rel}" font-family="${look.font}" font-size="${size * k}" fill="${ink}" transform="rotate(${(rnd() * 2.4).toFixed(2)} ${x} ${y})">${esc(text)}</text>`;
  };
  const print = (text: string, x: number, y: number, px = 22) => `<text x="${x}" y="${y}" font-family="Arial" font-size="${px}" fill="#46604f">${text}</text>`;
  const form = look.paper !== "plain";
  const cols = form ? [70, 190, 520, 720] : [70, 200, 520, 700];
  const out: string[] = [];
  const lines: string[] = [];
  if (form) {
    out.push(print("NOTA NO. ______", 70, 110, 30), print("Tanggal", 560, 100), print("Tuan / Toko", 560, 160));
    for (const y of [240, 300, ...Array.from({ length: 7 }, (_, i) => 380 + i * 78)]) lines.push(`<path d="M55 ${y}H945" stroke="#6f8a78" stroke-width="2"/>`);
    for (const x of [55, 175, 505, 705, 945]) lines.push(`<path d="M${x} 240V848" stroke="#6f8a78" stroke-width="2"/>`);
    out.push(print("BANYAK", 72, 280, 20), print("NAMA BARANG", 260, 280, 20), print("HARGA", 570, 280, 20), print("JUMLAH", 780, 280, 20), print("Jumlah Rp.", 560, 905), print("Tanda terima", 80, 905), print("Hormat kami,", 640, 1060));
    if (n.date) out.push(hand(n.date, 660, 100, 0.8));
    if (n.shop) out.push(hand(n.shop, 560, 215, 0.78));
  } else {
    for (let y = 130; y < 1100; y += 72) lines.push(`<path d="M0 ${y}H1000" stroke="#b9cbe0" stroke-width="1.5"/>`);
    if (n.shop) out.push(hand(n.shop, 70, 115));
    if (n.date) out.push(hand(n.date, n.shop ? 660 : 70, n.shop ? 190 : 115, 0.9));
  }
  n.lines.forEach((l, i) => {
    const y = 358 + i * 78;
    out.push(hand(l.q, cols[0], y), hand(l.p, cols[1], y, 0.92), hand(l.u ?? "", cols[2], y, 0.92), hand(l.a ?? "", cols[3], y, 0.95));
    if (l.strike) out.push(`<path d="M60 ${y - 8} Q 400 ${y - 26} 930 ${y - 12}" stroke="${ink}" stroke-width="5" fill="none"/><path d="M62 ${y - 18} Q 500 ${y - 4} 925 ${y - 20}" stroke="${ink}" stroke-width="4" fill="none"/>`);
  });
  const foot = form ? 912 : 358 + n.lines.length * 78 + 30;
  if (n.total) out.push(hand(n.total, 715, foot));
  if (n.foot) out.push(hand(n.foot, 90, foot + 90, 1.1));
  const shake = look.shake ?? 6;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1180"><defs>
<filter id="h" x="-3%" y="-3%" width="106%" height="106%"><feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="3" seed="${seed}"/><feDisplacementMap in="SourceGraphic" scale="${shake * 1.6}" xChannelSelector="R" yChannelSelector="G"/></filter></defs>
<rect width="1000" height="1180" fill="${form ? "#f4f6ea" : "#fbfaf4"}"/>${lines.join("")}<g filter="url(#h)">${out.join("")}</g></svg>`;
}

// Light falls from one corner; the other one is in shadow.
const shadow = (w: number, h: number, dark: number) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#000" stop-opacity="${0.04 + dark * 0.35}"/><stop offset="1" stop-color="#0a0806" stop-opacity="${0.16 + dark}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/></svg>`);

await Promise.all(
  notas.map(async (n, i) => {
    const file = `${dir}${n.id}.jpg`;
    if (existsSync(file) && !process.argv.includes("--all")) return;
    const table = "#8a6a4c";
    const paper = await sharp(Buffer.from(draw(n, i + 1))).rotate((n.look.tilt ?? 0) + 0.6, { background: table }).extend({ top: 50, bottom: 60, left: 45, right: 45, background: table }).png().toBuffer();
    const { width = 1, height = 1 } = await sharp(paper).metadata();
    const noise = await sharp({ create: { width, height, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 14 } } }).png().toBuffer();
    const lit = await sharp(paper).composite([{ input: noise, blend: "soft-light" }, { input: shadow(width, height, (n.look.dark ?? 0) * 0.8) }]).png().toBuffer();
    await sharp(lit).blur(0.4 + (n.look.blur ?? 0)).jpeg({ quality: 72 }).toFile(file);
  }),
);
console.log(`${notas.length} photos in ${dir}`);
