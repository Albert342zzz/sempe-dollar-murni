"use client";

// The admin assistant chat. One question at a time; earlier questions and
// answers go along as history so follow-ups ("kalau bulan lalu?") work.
// Phone first: big text, big buttons (shared Button), the input stays at the
// bottom. Two shapes: "page" (the /admin/assistant page) and "panel" (the
// floating chat window opened from the round button on every admin page).

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { FiAlertCircle, FiDatabase, FiMessageSquare, FiPlus, FiSend, FiThumbsDown, FiThumbsUp, FiX } from "react-icons/fi";
import { rateAnswer } from "@/app/admin/ai/actions";
import Button from "@/components/Button";
import AssistantMarkdown from "@/components/Admin/assistant/AssistantMarkdown";
import { stepLabels, type StepInfo } from "@/lib/assistant/step-labels";

type Msg =
  | { id: number; role: "user"; text: string }
  | { id: number; role: "assistant"; text: string; steps: StepInfo[]; callId?: string }
  | { id: number; role: "error"; text: string; question: string };

type Props = {
  enabled: boolean;
  // e.g. "Gemini (gemini-3.5-flash)"; shown small under the input.
  providerLabel: string | null;
  suggestions: string[];
  variant?: "page" | "panel";
  onClose?: () => void; // panel: the close button
};

const MAX_LENGTH = 1000;

// Question/answer pairs that succeeded, oldest first (failed questions are left out).
function historyOf(messages: Msg[]) {
  const turns: { role: "user" | "assistant"; text: string }[] = [];
  messages.forEach((m, i) => {
    const next = messages[i + 1];
    if (m.role === "user" && next?.role === "assistant") {
      turns.push({ role: "user", text: m.text }, { role: "assistant", text: next.text });
    }
  });
  return turns;
}

export default function AssistantChat({ enabled, providerLabel, suggestions, variant = "page", onClose }: Props) {
  const panel = variant === "panel";
  const inputId = panel ? "assistant-panel-input" : "assistant-input";
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const nextId = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Keep the newest message (or the "thinking" bubble) in view; an empty chat
  // stays at the top, where its greeting is.
  useEffect(() => {
    if (messages.length === 0 && !busy) return;
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  // Grow the input with its text, up to its max height.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [input]);

  async function ask(question: string, base: Msg[]) {
    const q = question.trim();
    if (!q || busy || !enabled) return;
    const withQuestion: Msg[] = [...base, { id: nextId.current++, role: "user", text: q }];
    setMessages(withQuestion);
    setInput("");
    setBusy(true);

    let reply: Msg;
    try {
      const res = await fetch("/api/admin/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, history: historyOf(base) }),
      });
      const data = await res.json().catch(() => null);
      reply =
        res.ok && data?.answer
          ? { id: nextId.current++, role: "assistant", text: data.answer, steps: data.steps ?? [], callId: data.callId }
          : { id: nextId.current++, role: "error", text: data?.error ?? "Terjadi kesalahan.", question: q };
    } catch {
      reply = {
        id: nextId.current++,
        role: "error",
        text: "Tidak bisa terhubung. Periksa internet, lalu coba lagi.",
        question: q,
      };
    }
    setMessages([...withQuestion, reply]);
    setBusy(false);
  }

  // Retry: drop the failed question and its error, then ask again.
  function retry(error: Extract<Msg, { role: "error" }>) {
    const at = messages.findIndex((m) => m.id === error.id);
    void ask(error.question, messages.slice(0, Math.max(0, at - 1)));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void ask(input, messages);
  }

  // Enter sends, Shift+Enter starts a new line (not while typing with an IME).
  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void ask(input, messages);
    }
  }

  function reset() {
    setMessages([]);
    setInput("");
    inputRef.current?.focus();
  }

  return (
    <div data-hide-tabbar={panel ? undefined : ""} className={panel ? "flex h-full min-h-0 flex-col" : "flex min-h-[calc(100dvh-3.5rem)] flex-col md:min-h-dvh"}>
      <header className={panel ? "bg-ink px-4 py-3 text-cream" : "border-b border-brown/10 px-4 py-4 sm:px-6 md:px-8"}>
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <div
            className={`flex shrink-0 items-center justify-center bg-terracotta text-white shadow-sm ${
              panel ? "h-9 w-9 rounded-full text-base" : "h-11 w-11 rounded-2xl text-xl"
            }`}
          >
            <FiMessageSquare />
          </div>
          <div className="min-w-0 flex-1">
            {panel ? (
              <p className="font-semibold leading-tight">Asisten AI</p>
            ) : (
              <h1 className="text-xl font-semibold text-ink sm:text-2xl">Asisten AI</h1>
            )}
            <p className={panel ? "truncate text-xs text-cream/60" : "text-sm text-ink/60"}>
              Tanya soal penjualan dengan bahasa sehari-hari.
            </p>
          </div>
          {messages.length > 0 && (
            <Button
              size="sm"
              variant="secondary"
              onClick={reset}
              disabled={busy}
              className={panel ? "shrink-0 border-cream/30 bg-transparent text-cream hover:bg-cream/10" : "shrink-0"}
            >
              <FiPlus /> Baru
            </Button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup asisten"
              className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-cream/60 transition hover:bg-cream/10 hover:text-cream"
            >
              <FiX className="text-xl" />
            </button>
          )}
        </div>
      </header>

      <div className={panel ? "min-h-0 flex-1 overflow-y-auto bg-cream-soft px-4 py-5" : "flex-1 px-4 py-6 sm:px-6 md:px-8"}>
        <div className="mx-auto max-w-3xl space-y-5">
          {!enabled ? (
            <div className="rounded-2xl border border-dashed border-brown/25 bg-cream p-8 text-center">
              <FiAlertCircle className="mx-auto text-3xl text-brown/50" />
              <h2 className="mt-3 text-lg font-semibold text-ink">Asisten belum aktif</h2>
              <p className="mt-1 text-sm text-ink/60">
                Atur <code className="rounded bg-brown/10 px-1">ASSISTANT_PROVIDER</code> dan API key-nya di
                pengaturan server.
              </p>
            </div>
          ) : messages.length === 0 ? (
            <div className="py-4 text-center sm:py-10">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-terracotta/10 text-3xl text-terracotta">
                <FiMessageSquare />
              </div>
              <h2 className="mt-4 text-xl font-semibold text-ink">Mau tahu apa hari ini?</h2>
              <p className="mt-1 text-ink/60">Pilih contoh di bawah, atau tulis pertanyaanmu sendiri.</p>
              <div className={`mt-6 grid gap-3 ${panel ? "" : "sm:grid-cols-2"}`}>
                {suggestions.map((s) => (
                  <Button
                    key={s}
                    variant="secondary"
                    onClick={() => void ask(s, messages)}
                    className="justify-start text-left font-medium sm:min-h-14 sm:w-full sm:rounded-2xl sm:px-5 sm:text-base"
                  >
                    {s}
                  </Button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => <Bubble key={m.id} msg={m} onRetry={retry} busy={busy} />)
          )}

          {busy && <Thinking />}
          <div ref={endRef} />
        </div>
      </div>

      <form
        onSubmit={submit}
        className={
          panel
            ? "border-t border-brown/10 bg-cream px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            : "sticky bottom-0 border-t border-brown/10 bg-cream-soft/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:px-6 md:px-8"
        }
      >
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <label htmlFor={inputId} className="sr-only">
            Pertanyaan
          </label>
          <textarea
            id={inputId}
            ref={inputRef}
            rows={1}
            value={input}
            maxLength={MAX_LENGTH}
            disabled={!enabled}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Tulis pertanyaan…"
            className="max-h-40 min-h-14 flex-1 resize-none rounded-2xl border-2 border-brown/20 bg-white/70 px-4 py-3.5 text-base text-ink outline-none transition placeholder:text-ink/40 focus:border-terracotta disabled:opacity-50 sm:min-h-10 sm:rounded-lg sm:border sm:py-2 sm:text-sm"
          />
          <Button
            type="submit"
            aria-label="Kirim"
            disabled={!enabled || busy || !input.trim()}
            className="w-14 shrink-0 px-0 sm:w-auto sm:px-4"
          >
            <FiSend className="text-xl sm:text-base" />
            <span className="hidden sm:inline">Kirim</span>
          </Button>
        </div>
        <p className="mx-auto mt-2 max-w-3xl text-xs text-ink/45">
          Angka diambil langsung dari data penjualan, tapi AI tetap bisa keliru.
          {providerLabel && <span className="whitespace-nowrap"> · {providerLabel}</span>}
        </p>
      </form>
    </div>
  );
}

function Bubble({
  msg,
  onRetry,
  busy,
}: {
  msg: Msg;
  onRetry: (m: Extract<Msg, { role: "error" }>) => void;
  busy: boolean;
}) {
  if (msg.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-3xl rounded-br-md bg-terracotta px-4 py-3 text-base text-white sm:text-[15px]">
          {msg.text}
        </div>
      </div>
    );
  }

  if (msg.role === "error") {
    return (
      <div className="flex justify-start">
        <div className="max-w-[92%] rounded-3xl rounded-bl-md border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          <p className="flex items-start gap-2">
            <FiAlertCircle className="mt-1 shrink-0" />
            <span>{msg.text}</span>
          </p>
          <Button size="sm" variant="secondary" onClick={() => onRetry(msg)} disabled={busy} className="mt-3">
            Coba lagi
          </Button>
        </div>
      </div>
    );
  }

  const checked = stepLabels(msg.steps);
  return (
    <div className="flex justify-start">
      <div className="w-full max-w-[92%] rounded-3xl rounded-bl-md border border-brown/10 bg-cream px-4 py-3 text-base leading-relaxed text-ink/90 sm:px-5 sm:text-[15px]">
        <AssistantMarkdown text={msg.text} />
        {checked.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-brown/10 pt-3 text-xs text-ink/55">
            <span>Data yang dicek:</span>
            {checked.map((c) => (
              <span
                key={c.label}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${
                  c.ok ? "bg-olive/10 text-olive" : "bg-red-50 text-red-700"
                }`}
              >
                <FiDatabase className="shrink-0" />
                {c.label}
              </span>
            ))}
          </div>
        )}
        {msg.callId && <RateAnswer callId={msg.callId} />}
      </div>
    </div>
  );
}

// 👍 / 👎, read back on /admin/ai. Tapping the same one again takes it back.
function RateAnswer({ callId }: { callId: string }) {
  const [rating, setRating] = useState<1 | -1 | null>(null);
  const [failed, setFailed] = useState(false);

  async function rate(value: 1 | -1) {
    const before = rating;
    const next = rating === value ? null : value;
    setRating(next);
    setFailed(false);
    const ok = await rateAnswer(callId, next).then((r) => r.ok, () => false);
    if (ok) return;
    setRating(before);
    setFailed(true);
  }

  const button = (value: 1 | -1, label: string, icon: React.ReactNode) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={rating === value}
      onClick={() => void rate(value)}
      className={`flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-lg transition sm:h-8 sm:w-8 sm:rounded-lg sm:text-base ${
        rating === value ? (value === 1 ? "bg-olive text-white" : "bg-red-600 text-white") : "text-ink/50 hover:bg-brown/10 hover:text-ink"
      }`}
    >
      {icon}
    </button>
  );
  return (
    <div className="mt-2 flex items-center gap-1">
      {button(1, "Jawaban benar", <FiThumbsUp />)}
      {button(-1, "Jawaban salah", <FiThumbsDown />)}
      <span role="status" className="ml-1 text-sm text-ink/60">
        {failed ? "Belum tersimpan, coba lagi." : rating ? "Terima kasih." : ""}
      </span>
    </div>
  );
}

function Thinking() {
  return (
    <div className="flex justify-start" role="status">
      <div className="flex items-center gap-3 rounded-3xl rounded-bl-md border border-brown/10 bg-cream px-4 py-3 text-sm text-ink/60">
        <span className="flex gap-1">
          {[0, 150, 300].map((d) => (
            <span
              key={d}
              className="inline-block h-2 w-2 animate-bounce rounded-full bg-brown/40"
              style={{ animationDelay: `${d}ms` }}
            />
          ))}
        </span>
        Sedang mengecek data…
      </div>
    </div>
  );
}
