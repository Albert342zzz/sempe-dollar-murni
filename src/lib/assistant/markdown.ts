// A small Markdown reader for the assistant's answers. Pure (client and server).
//
// Models answer in Markdown (**bold**, bullet lists, sometimes headings). This
// turns the common subset into plain data that AssistantMarkdown renders as
// React elements. No HTML from the model is ever inserted into the page, so a
// "<script>" in an answer stays visible text.

export type Inline = { text: string; bold?: boolean; italic?: boolean; code?: boolean };

export type ListItem = { depth: number; marker: string | null; inlines: Inline[] };

export type MdBlock =
  | { type: "p"; inlines: Inline[] }
  | { type: "heading"; inlines: Inline[] }
  | { type: "list"; items: ListItem[] }
  | { type: "hr" }
  | { type: "pre"; text: string };

const INLINE = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\s][^*\n]*\*)/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    const i = m.index ?? 0;
    if (i > last) out.push({ text: text.slice(last, i) });
    const tok = m[0];
    if (tok.startsWith("`")) out.push({ text: tok.slice(1, -1), code: true });
    else if (tok.startsWith("**")) out.push({ text: tok.slice(2, -2), bold: true });
    else out.push({ text: tok.slice(1, -1), italic: true });
    last = i + tok.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

const HR = /^\s*([-*_])(\s*\1){2,}\s*$/;
const HEADING = /^\s*#{1,6}\s+(.*)$/;
const LIST = /^(\s*)([-*•]|\d+[.)])\s+(.*)$/;
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_RULE = /^\s*\|?[\s:|-]+\|[\s:|-]*$/;
const FENCE = /^\s*```/;

export function parseMarkdown(source: string): MdBlock[] {
  const lines = source.replace(/\r/g, "").split("\n");
  const blocks: MdBlock[] = [];
  let para: string[] = [];

  const flush = () => {
    if (para.length) blocks.push({ type: "p", inlines: parseInline(para.join("\n").trim()) });
    para = [];
  };
  const lastBlock = () => blocks[blocks.length - 1];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (FENCE.test(line)) {
      flush();
      const body: string[] = [];
      while (++i < lines.length && !FENCE.test(lines[i])) body.push(lines[i]);
      blocks.push({ type: "pre", text: body.join("\n") });
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    if (TABLE_ROW.test(line)) {
      // Tables don't fit a phone screen; show them as aligned text instead.
      flush();
      const rows: string[] = [];
      for (; i < lines.length && TABLE_ROW.test(lines[i]); i++) {
        if (!TABLE_RULE.test(lines[i])) rows.push(lines[i].trim());
      }
      i--;
      blocks.push({ type: "pre", text: rows.join("\n") });
      continue;
    }
    if (HR.test(line)) {
      flush();
      blocks.push({ type: "hr" });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      blocks.push({ type: "heading", inlines: parseInline(heading[1].replace(/#+\s*$/, "").trim()) });
      continue;
    }
    const item = LIST.exec(line);
    if (item) {
      flush();
      const depth = Math.min(3, Math.floor(item[1].replace(/\t/g, "  ").length / 2));
      const marker = /\d/.test(item[2]) ? item[2].replace(")", ".") : null;
      const entry: ListItem = { depth, marker, inlines: parseInline(item[3].trim()) };
      const prev = lastBlock();
      if (prev?.type === "list") prev.items.push(entry);
      else blocks.push({ type: "list", items: [entry] });
      continue;
    }
    // An indented line right after a list item continues that item.
    const prev = lastBlock();
    if (!para.length && prev?.type === "list" && /^\s+\S/.test(line)) {
      const it = prev.items[prev.items.length - 1];
      it.inlines.push({ text: " " }, ...parseInline(line.trim()));
      continue;
    }
    para.push(line);
  }
  flush();
  return blocks;
}
