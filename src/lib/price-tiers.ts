// Which price a shop pays. Three layers, most specific first:
//   1. the shop's own special price ("harga khusus"),
//   2. its price group's price ("golongan harga", e.g. Kulakan),
//   3. the general price list (also the website's price).
// Price lists are keyed per product, e.g. "flavorId|sizeLabel".

export type PriceList = Record<string, number>;

export const TIER_NAME_MAX = 40;
export const GENERAL_TIER_LABEL = "Eceran (umum)";

export function shopPrice(
  key: string,
  general: PriceList,
  tier?: PriceList,
  special?: PriceList
): number {
  return special?.[key] ?? tier?.[key] ?? general[key] ?? 0;
}

// The shop's prices that differ from the general list: its group's prices
// with its special prices on top. Undefined when it has neither.
export function shopPriceList(tier?: PriceList, special?: PriceList): PriceList | undefined {
  const hasTier = !!tier && Object.keys(tier).length > 0;
  const hasSpecial = !!special && Object.keys(special).length > 0;
  if (!hasTier && !hasSpecial) return undefined;
  return { ...tier, ...special };
}

// Why a price isn't the general one, for the tag next to it: "harga khusus" or
// "harga Kulakan". Null for a general price and for one typed by hand.
export type ShopTags = { special: PriceList; tier: { name: string; list: PriceList } | null };

export function priceTag(key: string, price: number, shop?: ShopTags): string | null {
  const special = shop?.special[key];
  if (special !== undefined) return special === price ? "harga khusus" : null;
  return shop?.tier && shop.tier.list[key] === price ? `harga ${shop.tier.name}` : null;
}

// What a receipt form tells the user about the shop's prices.
export function priceNote(tierName: string | null, specialCount: number): string | null {
  const special = specialCount > 0 ? `${specialCount} harga khusus` : "";
  if (tierName && special) return `Pakai harga ${tierName} + ${special}`;
  if (tierName) return `Pakai harga ${tierName}`;
  if (special) return `Pakai harga khusus toko ini (${specialCount} produk)`;
  return null;
}

export function cleanTierName(name: string): string {
  return name.replace(/\s+/g, " ").trim().slice(0, TIER_NAME_MAX);
}
