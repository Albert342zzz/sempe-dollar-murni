// AI answers mark bold words as **word**, even when asked for plain text.
// Splits a text into normal and bold parts. While an answer is still coming
// in, a "**" without its partner is left out instead of shown.

export type TextPart = { text: string; bold: boolean };

export function boldParts(text: string): TextPart[] {
  const parts = text.split(/\*\*([^*\n]+)\*\*/); // odd places are the bold words
  return parts.map((t, i) => ({ text: i % 2 ? t : t.replaceAll("**", ""), bold: i % 2 === 1 })).filter((p) => p.text);
}
