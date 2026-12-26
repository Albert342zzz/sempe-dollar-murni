// The phone theme: ring-shaped "dollar" sempe drawn as soft rings on the
// brand brown. Fills its (relative, overflow-hidden) parent.
const RINGS = [
  { cx: 340, cy: 30, r: 70, w: 26 },
  { cx: 300, cy: 150, r: 34, w: 13 },
  { cx: 30, cy: 190, r: 48, w: 18 },
  { cx: 140, cy: -10, r: 26, w: 10 },
];

export default function SempeRings({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 390 260"
      preserveAspectRatio="xMidYMin slice"
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
    >
      {RINGS.map((c) => (
        <circle key={`${c.cx}-${c.cy}`} cx={c.cx} cy={c.cy} r={c.r} fill="none" stroke="#f4ebe1" strokeOpacity="0.09" strokeWidth={c.w} />
      ))}
      {RINGS.map((c) => (
        <circle key={`d-${c.cx}-${c.cy}`} cx={c.cx} cy={c.cy} r={c.r} fill="none" stroke="#f4ebe1" strokeOpacity="0.12" strokeWidth="1.5" strokeDasharray="2 7" />
      ))}
    </svg>
  );
}
