// A shop's special prices, grouped the way people say them: "all flavors 250gr
// for Rp 14.000". Kept in the database per flavor and size.

export type SpecialGroup = { sizeId: number; price: number; flavorIds: string[] };
// price null = back to the normal price
export type SpecialChange = { flavorId: string; sizeId: number; price: number | null };

export function groupSpecials(
  current: Record<string, number>, // "flavorId|sizeId" -> price
  catalog: { flavors: { id: string }[]; sizes: { id: number }[] },
): SpecialGroup[] {
  const groups: SpecialGroup[] = [];
  for (const s of catalog.sizes) {
    for (const f of catalog.flavors) {
      const price = current[`${f.id}|${s.id}`];
      if (price === undefined) continue;
      const group = groups.find((g) => g.sizeId === s.id && g.price === price);
      if (group) group.flavorIds.push(f.id);
      else groups.push({ sizeId: s.id, price, flavorIds: [f.id] });
    }
  }
  return groups;
}

// What to save when `from` (null = nothing yet) becomes `to`: only the prices
// that change, so two people editing the same shop don't undo each other.
export function specialChanges(from: SpecialGroup | null, to: SpecialGroup): SpecialChange[] {
  const kept = (flavorId: string) => from?.sizeId === to.sizeId && to.flavorIds.includes(flavorId);
  return [
    ...(from?.flavorIds ?? []).filter((f) => !kept(f)).map((flavorId) => ({ flavorId, sizeId: from!.sizeId, price: null })),
    ...to.flavorIds
      .filter((f) => !(from && from.sizeId === to.sizeId && from.price === to.price && from.flavorIds.includes(f)))
      .map((flavorId) => ({ flavorId, sizeId: to.sizeId, price: to.price })),
  ];
}
