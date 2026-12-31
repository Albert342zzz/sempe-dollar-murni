import { eloquia } from "@/lib/fonts";

// The name of the business in type, until it has a logo of its own.
export default function Wordmark({ className = "text-2xl" }: { className?: string }) {
  return (
    <span className={`${eloquia.className} block whitespace-nowrap leading-none tracking-normal text-ink ${className}`}>
      Sempe Dollar <span className="italic text-terracotta">Murni</span>
    </span>
  );
}
