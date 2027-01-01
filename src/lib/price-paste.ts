// "Tempel daftar harga": a whole price list as text, from a chat or a
// spreadsheet. Pure: the page previews it, the save action reads it again.
//
//   Harga Eceran
//   Rasa | 230 gr | 500 gr
//   Wijen | 10.000 | 20.000
//   Keju, Kopi | 12.000 | -
//
//   Harga Kulakan
//   ...
//
// Cells are split by | or a tab. An empty cell or "-" leaves that price as it is.

import { cleanTierName } from "@/lib/price-tiers";

export type PastedPrice = { flavorId: string; sizeLabel: string; price: number };
export type PastedList = { name: string | null; prices: PastedPrice[] }; // null: the general list
export type PricePaste = { lists: PastedList[]; newSizes: string[]; problems: string[] };

export const PASTE_MAX = 20_000;
const SIZE_MAX = 40;
const MIN_PRICE = 500; // "20" instead of "20.000" is a typing mistake
const MAX_PRICE = 2_000_000_000; // fits a Postgres integer

const keyOf = (s: string) => s.toLowerCase().replace(/\s+/g, "");
const isGeneral = (name: string) => /^(eceran|umum|eceran \(umum\))$/i.test(name);

function readPrice(cell: string): number | null {
  const text = cell.replace(/^rp\.?\s*/i, "");
  if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(text)) return null;
  const price = Number(text.replace(/\./g, ""));
  return price >= MIN_PRICE && price <= MAX_PRICE ? price : null;
}

export function parsePricePaste(text: string, flavors: { id: string; name: string }[], sizes: { label: string }[]): PricePaste {
  const problems: string[] = [];
  const newSizes: string[] = [];
  const lists: PastedList[] = [];
  if (text.length > PASTE_MAX) return { lists, newSizes, problems: ["Teksnya terlalu panjang."] };

  const flavorIds = new Map(flavors.map((f) => [keyOf(f.name), f.id]));
  const labels = new Map(sizes.map((s) => [keyOf(s.label), s.label]));
  let list: PastedList | null = null;
  let columns: string[] | null = null;

  text.split(/\r?\n/).forEach((raw, i) => {
    const at = `Baris ${i + 1}`;
    const line = raw.trim();
    if (!line || /^[\s|:-]+$/.test(line)) return; // blank, or the rule under a table's head

    if (!/[|\t]/.test(line)) {
      const name = cleanTierName(line.replace(/^(daftar\s+)?harga\s+/i, "").replace(/:$/, ""));
      const wanted = isGeneral(name) ? null : name;
      if (lists.some((l) => (l.name && keyOf(l.name)) === (wanted && keyOf(wanted)))) problems.push(`${at}: daftar "${name}" ditulis dua kali.`);
      list = { name: wanted, prices: [] };
      lists.push(list);
      columns = null;
      return;
    }

    // A tab can stand before an empty cell, so only the | of a table is trimmed.
    const cells = (raw.includes("|") ? line.replace(/^\||\|$/g, "") : raw).split(/[|\t]/).map((c) => c.trim());
    if (!list) return void problems.push(`${at}: tulis dulu nama daftarnya, misalnya "Harga Eceran".`);

    if (/^rasa$/i.test(cells[0])) {
      columns = cells.slice(1).map((c) => {
        const known = labels.get(keyOf(c));
        if (known) return known;
        const label = c.replace(/\s+/g, " ");
        if (!label || label.length > SIZE_MAX) problems.push(`${at}: nama ukuran "${label}" kosong atau terlalu panjang.`);
        else {
          labels.set(keyOf(label), label);
          newSizes.push(label);
        }
        return label;
      });
      if (new Set(columns).size < columns.length) problems.push(`${at}: ada ukuran yang ditulis dua kali.`);
      return;
    }

    if (!columns) return void problems.push(`${at}: baris "Rasa | ukuran | ukuran" belum ada.`);
    if (cells.length - 1 > columns.length) return void problems.push(`${at}: harganya lebih banyak dari ukurannya.`);

    for (const name of cells[0].split(/[,/]/).map((n) => n.trim())) {
      const flavorId = flavorIds.get(keyOf(name));
      if (!flavorId) {
        problems.push(`${at}: rasa "${name}" tidak ada.`);
        continue;
      }
      if (list.prices.some((p) => p.flavorId === flavorId)) {
        problems.push(`${at}: rasa "${name}" ditulis dua kali.`);
        continue;
      }
      cells.slice(1).forEach((cell, c) => {
        if (!cell || /^[-–—]$/.test(cell)) return;
        const price = readPrice(cell);
        if (price === null) problems.push(`${at}: harga "${cell}" tidak terbaca. Tulis seperti 20.000.`);
        else list!.prices.push({ flavorId, sizeLabel: columns![c], price });
      });
    }
  });

  for (const l of lists) if (!l.prices.length) problems.push(`Daftar "${l.name ?? "Eceran"}" belum ada harganya.`);
  return { lists, newSizes, problems: [...new Set(problems)] };
}
