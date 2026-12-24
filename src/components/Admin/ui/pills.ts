// Round filter / tab buttons. On phones a row of them is one line that slides
// sideways (PILL_ROW) with thumb-sized buttons; from `md` up they wrap.
export const PILL_ROW =
  "flex gap-2 max-md:-mx-4 max-md:overflow-x-auto max-md:px-4 max-md:pb-1 max-md:[scrollbar-width:none] md:flex-wrap max-md:[&::-webkit-scrollbar]:hidden";

export function pillClass(on: boolean, size: "md" | "sm" = "md") {
  const pad = size === "md" ? "md:px-4 md:py-1.5 md:text-sm" : "md:px-3 md:py-1 md:text-xs";
  return `inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border whitespace-nowrap transition max-md:min-h-11 max-md:px-4 max-md:text-base max-md:font-medium disabled:cursor-not-allowed disabled:opacity-40 ${pad} ${
    on ? "border-terracotta bg-terracotta text-white" : "border-brown/20 text-ink/70 hover:bg-cream max-md:bg-white"
  }`;
}
