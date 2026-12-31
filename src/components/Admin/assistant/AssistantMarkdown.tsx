// Renders an assistant answer (Markdown subset, see lib/assistant/markdown.ts)
// as plain React elements. Nothing from the model is inserted as HTML.

import { Fragment } from "react";
import { parseMarkdown, type Inline } from "@/lib/assistant/markdown";

function Inlines({ parts }: { parts: Inline[] }) {
  return parts.map((p, i) => {
    if (p.code) {
      return (
        <code key={i} className="rounded bg-brown/10 px-1 font-mono text-[0.9em]">
          {p.text}
        </code>
      );
    }
    if (p.bold) return <strong key={i} className="font-semibold text-ink">{p.text}</strong>;
    if (p.italic) return <em key={i}>{p.text}</em>;
    return <Fragment key={i}>{p.text}</Fragment>;
  });
}

export default function AssistantMarkdown({ text }: { text: string }) {
  return parseMarkdown(text).map((b, i) => {
    switch (b.type) {
      case "heading":
        return (
          <p key={i} className="mt-4 font-semibold text-ink first:mt-0">
            <Inlines parts={b.inlines} />
          </p>
        );
      case "list":
        return (
          <ul key={i} className="my-2 space-y-1.5 first:mt-0 last:mb-0">
            {b.items.map((it, j) => (
              <li key={j} className="flex gap-2" style={{ paddingLeft: `${it.depth * 1.25}rem` }}>
                <span className="shrink-0 font-medium text-terracotta" aria-hidden>
                  {it.marker ?? (it.depth === 0 ? "•" : "◦")}
                </span>
                <span className="min-w-0">
                  <Inlines parts={it.inlines} />
                </span>
              </li>
            ))}
          </ul>
        );
      case "hr":
        return <hr key={i} className="my-3 border-brown/15" />;
      case "pre":
        return (
          <pre key={i} className="my-2 overflow-x-auto rounded-xl bg-cream-soft p-3 font-mono text-xs leading-relaxed">
            {b.text}
          </pre>
        );
      default:
        return (
          <p key={i} className="my-2 whitespace-pre-line first:mt-0 last:mb-0">
            <Inlines parts={b.inlines} />
          </p>
        );
    }
  });
}
