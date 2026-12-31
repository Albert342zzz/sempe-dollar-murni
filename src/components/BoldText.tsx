import { boldParts } from "@/lib/bold";

// An AI answer with its **bold** words shown bold (never as HTML).
export default function BoldText({ text }: { text: string }) {
  return boldParts(text).map((p, i) => (p.bold ? <strong key={i}>{p.text}</strong> : <span key={i}>{p.text}</span>));
}
