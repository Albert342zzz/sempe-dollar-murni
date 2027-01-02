import { FiTag } from "react-icons/fi";

// "harga khusus" next to a price that isn't the general one (see priceTag in
// lib/price-tiers). Only for the admin, never on what the shop receives.
export default function PriceTag({ text, big }: { text: string | null | undefined; big?: boolean }) {
  if (!text) return null;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full bg-gold/25 px-2 py-0.5 align-middle font-semibold whitespace-nowrap text-brown ${big ? "text-sm" : "text-xs"}`}>
      <FiTag aria-hidden /> {text}
    </span>
  );
}
