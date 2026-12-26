// Compares a draft made from a photo with the answer, field by field.
//
// The number that matters most is "silent": a field that is wrong while the
// screen gives no warning about it. An admin can fix a marked mistake; an
// unmarked one ends up in the books.

import { customerKey } from "@/lib/customer-key";
import type { PhotoDraft, PhotoWarning } from "@/lib/nota-photo/check";
import { SHOPS, type Answer, type Nota } from "./notas";

export type Field = PhotoWarning["about"];
export type Grade = { wrong: Field[]; silent: Field[]; falseAlarm: Field[]; missedWarning: boolean; linesRight: number; linesAll: number; notes: string[] };

// Lines as "Keju|350gr|10|22000", so both sides compare as text.
const answerLines = (a: Answer) => a.lines.map(([flavor, size, qty, price]) => `${flavor}|${size}|${qty}|${price}`);
const draftLines = (d: PhotoDraft) => Object.entries(d.items).map(([key, i]) => `${key}|${i.qty}|${i.price}`);

// draft null: the photo was judged not to be a nota.
export function gradeDraft(nota: Nota, draft: PhotoDraft | null): Grade {
  const grade: Grade = { wrong: [], silent: [], falseAlarm: [], missedWarning: false, linesRight: 0, linesAll: nota.answer?.lines.length ?? 0, notes: [] };
  if (!nota.answer || !draft) {
    if (Boolean(nota.answer) !== Boolean(draft)) {
      grade.wrong.push("items");
      // Refusing a real nota is visible to the admin; a draft from a shopping list isn't marked.
      if (draft && !draft.warnings.length) grade.silent.push("items");
      grade.notes.push(draft ? "made a draft of something that is no nota" : "refused a real nota");
    }
    return grade;
  }
  const a = nota.answer;
  const right = answerLines(a);
  const got = draftLines(draft);
  grade.linesRight = right.filter((l) => got.includes(l)).length;
  const check = (field: Field, ok: boolean, note: string) => {
    const warned = draft.warnings.some((w) => w.about === field) || (field === "items" && Object.keys(draft.rowWarnings).length > 0);
    if (!ok) {
      grade.wrong.push(field);
      grade.notes.push(`${field}: ${note}${warned ? "" : " (SILENT)"}`);
      if (!warned) grade.silent.push(field);
    } else if (warned && nota.mustWarn !== field && !(field === "payment" && a.payment === null) && !(field === "shop" && !SHOPS.includes(a.shop))) grade.falseAlarm.push(field);
    if (nota.mustWarn === field && !warned) grade.missedWarning = true;
  };
  check("items", grade.linesRight === right.length && got.length === right.length, `got ${got.join(", ") || "nothing"}`);
  check("date", draft.date === a.date, `got ${draft.date}`);
  check("shop", customerKey(draft.customer) === customerKey(a.shop), `got "${draft.customer}"`);
  check("payment", draft.payMode === (a.payment ?? "LUNAS") && (a.paid === undefined || Number(draft.paidText) === a.paid), `got ${draft.payMode} ${draft.paidText}`);
  if (grade.missedWarning) grade.notes.push(`no warning about ${nota.mustWarn}, though the paper is wrong or incomplete there`);
  return grade;
}
