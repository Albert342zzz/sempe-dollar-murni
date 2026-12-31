import Image from "next/image";

// The round logo of the business. A vector, so it stays sharp at any size; the
// size on the page comes from `className`.
export default function Logo({ className = "size-16", priority = false }: { className?: string; priority?: boolean }) {
  return (
    <Image
      src="/images/logo/dollar-wijen-murni.svg"
      alt="Sempe Dollar Murni"
      width={64}
      height={64}
      unoptimized
      loading={priority ? "eager" : "lazy"}
      className={className}
    />
  );
}
