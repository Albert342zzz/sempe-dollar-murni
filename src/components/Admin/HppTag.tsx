// "Masuk HPP" on the one expense category whose purchases count in the HPP
// (lib/cashbook MATERIAL_KEY). `on`: the category is the chosen one.
export default function HppTag({ on }: { on: boolean }) {
  return (
    <span className={`inline-block shrink-0 rounded-full px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap md:px-2 md:py-0 md:text-[11px] ${on ? "bg-white text-ink" : "bg-olive text-white"}`}>
      Masuk HPP
    </span>
  );
}

// Something typed by hand there is not in a recipe, so the HPP can't know it.
export function NotInHpp() {
  return <p className="mt-2 rounded-xl bg-gold/15 px-3 py-2 text-base text-ink md:text-sm">Yang ditulis sendiri belum otomatis masuk HPP. Yang otomatis hanya gas dan bahan di daftar.</p>;
}
