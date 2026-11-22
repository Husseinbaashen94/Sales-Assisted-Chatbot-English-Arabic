"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Lang, Localized, ProductSummary } from "@/lib/catalog";
import type { ChatEvent } from "@/lib/agent";
import { strings } from "@/lib/i18n";

interface Message {
  id: string;
  role: "user" | "assistant";
  text: string;
  products?: ProductSummary[];
  leadSaved?: boolean;
  handoff?: { whatsapp: string; phone: string };
  error?: string;
  greeting?: boolean;
}

interface Props {
  storeName: Localized;
  assistantName: Localized;
  defaultLanguage: Lang;
  variant?: "page" | "widget";
}

const STORAGE_KEY = "sales-chat-v1";

function uid(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function loadSaved(): { sessionId: string; lang: Lang; messages: Message[] } | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function save(state: { sessionId: string; lang: Lang; messages: Message[] }) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable (private mode, blocked); the chat still works */
  }
}

function greetingFor(lang: Lang, assistantName: Localized, storeName: Localized): Message {
  return {
    id: "greeting",
    role: "assistant",
    greeting: true,
    text: strings[lang].greeting(assistantName[lang], storeName[lang]),
  };
}

/** Render **bold** and keep line breaks; everything else is plain text. */
function RichText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : part,
      )}
    </>
  );
}

function formatPrice(n: number, lang: Lang) {
  return `${n.toLocaleString("en-US")} ${strings[lang].currency}`;
}

function ProductCard({ p, lang, onAsk }: { p: ProductSummary; lang: Lang; onAsk: (q: string) => void }) {
  const t = strings[lang];
  const onSale = p.salePrice !== null && p.salePrice < p.price;
  return (
    <button
      type="button"
      onClick={() => onAsk(lang === "ar" ? `أبي أعرف أكثر عن ${p.name.ar}` : `Tell me more about the ${p.name.en}`)}
      className="w-56 shrink-0 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 text-start transition hover:border-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
    >
      <div className="text-xs text-[var(--muted)]">{p.brand}</div>
      <div className="mt-0.5 line-clamp-2 text-sm font-semibold leading-snug">{p.name[lang]}</div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="font-bold text-[var(--accent)]">{formatPrice(onSale ? p.salePrice! : p.price, lang)}</span>
        {onSale && <span className="text-xs text-[var(--muted)] line-through">{formatPrice(p.price, lang)}</span>}
      </div>
      <div
        className={`mt-1 text-xs ${p.inStock ? (p.stockLeft ? "text-amber-600" : "text-emerald-600") : "text-rose-600"}`}
      >
        {!p.inStock ? t.outOfStock : p.stockLeft ? t.lowStock(p.stockLeft) : t.inStock}
      </div>
    </button>
  );
}

export default function Chat({ storeName, assistantName, defaultLanguage, variant = "page" }: Props) {
  const [lang, setLang] = useState<Lang>(defaultLanguage);
  const [sessionId, setSessionId] = useState<string>("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const t = strings[lang];

  // Restore the conversation after mount (localStorage is browser-only).
  useEffect(() => {
    const saved = loadSaved();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hydration from browser storage
    setSessionId(saved?.sessionId ?? uid());
    if (saved?.messages?.length) {
      setLang(saved.lang);
      setMessages(saved.messages);
    } else {
      setMessages([greetingFor(defaultLanguage, assistantName, storeName)]);
    }
  }, [assistantName, defaultLanguage, storeName]);

  useEffect(() => {
    if (sessionId && !busy) save({ sessionId, lang, messages });
  }, [sessionId, lang, messages, busy]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, status]);

  const updateLast = useCallback((fn: (m: Message) => Message) => {
    setMessages((prev) => [...prev.slice(0, -1), fn(prev[prev.length - 1])]);
  }, []);

  const send = useCallback(
    async (text: string) => {
      const content = text.trim();
      if (!content || busy || !sessionId) return;
      setInput("");
      setBusy(true);

      const userMsg: Message = { id: uid(), role: "user", text: content };
      const history = [...messages, userMsg];
      setMessages([...history, { id: uid(), role: "assistant", text: "" }]);

      const payload = history
        .filter((m) => !m.greeting && m.text.trim() && !m.error)
        .map((m) => ({ role: m.role, content: m.text.slice(0, 4000) }))
        .slice(-40);
      // The API needs the conversation to start with the customer.
      while (payload.length && payload[0].role !== "user") payload.shift();

      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId, language: lang, messages: payload }),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          const code = res.status === 429 ? "rate_limited" : "unknown";
          updateLast((m) => ({ ...m, error: code }));
          return;
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let nl: number;
          while ((nl = buffer.indexOf("\n")) >= 0) {
            const line = buffer.slice(0, nl).trim();
            buffer = buffer.slice(nl + 1);
            if (!line) continue;
            const event = JSON.parse(line) as ChatEvent;
            switch (event.type) {
              case "text":
                setStatus(null);
                updateLast((m) => ({ ...m, text: m.text + event.text }));
                break;
              case "status":
                setStatus(event.tool);
                break;
              case "products":
                updateLast((m) => ({ ...m, products: event.items }));
                break;
              case "lead_saved":
                updateLast((m) => ({ ...m, leadSaved: true }));
                break;
              case "handoff":
                updateLast((m) => ({ ...m, handoff: { whatsapp: event.whatsapp, phone: event.phone } }));
                break;
              case "error":
                updateLast((m) => ({ ...m, error: event.message }));
                break;
            }
          }
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") updateLast((m) => ({ ...m, error: "unknown" }));
      } finally {
        abortRef.current = null;
        setStatus(null);
        setBusy(false);
        inputRef.current?.focus();
      }
    },
    [busy, lang, messages, sessionId, updateLast],
  );

  const retry = useCallback(() => {
    // Drop the failed reply and the message that caused it, then resend that message.
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser) return;
    const idx = messages.lastIndexOf(lastUser);
    setMessages(messages.slice(0, idx));
    // Let state settle before resending.
    setTimeout(() => send(lastUser.text), 0);
  }, [messages, send]);

  const reset = () => {
    abortRef.current?.abort();
    const id = uid();
    setSessionId(id);
    setMessages([greetingFor(lang, assistantName, storeName)]);
  };

  const toggleLang = () => {
    const next: Lang = lang === "ar" ? "en" : "ar";
    setLang(next);
    // Re-greet in the new language if the customer hasn't started chatting yet.
    if (messages.every((m) => m.greeting)) setMessages([greetingFor(next, assistantName, storeName)]);
  };

  const showSuggestions = messages.length > 0 && messages.every((m) => m.greeting);

  return (
    <div
      dir={lang === "ar" ? "rtl" : "ltr"}
      lang={lang}
      className={`flex h-full min-h-0 flex-col bg-[var(--bg)] text-[var(--fg)] ${
        variant === "page" ? "mx-auto w-full max-w-2xl sm:my-6 sm:rounded-2xl sm:border sm:border-[var(--border)] sm:shadow-xl overflow-hidden" : ""
      }`}
    >
      <header className="flex items-center gap-3 bg-[var(--accent)] px-4 py-3 text-white">
        <div className="grid h-10 w-10 place-items-center rounded-full bg-white/20 text-lg font-bold" aria-hidden>
          {assistantName[lang].charAt(0)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">
            {assistantName[lang]} · {t.title}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-white/80">
            <span className="h-2 w-2 rounded-full bg-emerald-300" /> {storeName[lang]} — {t.online}
          </div>
        </div>
        <button onClick={toggleLang} className="rounded-lg px-2 py-1 text-sm hover:bg-white/15" type="button">
          {t.switchLang}
        </button>
        <button
          onClick={reset}
          className="rounded-lg px-2 py-1 text-sm hover:bg-white/15"
          type="button"
          title={t.newChat}
          aria-label={t.newChat}
        >
          ↻
        </button>
      </header>

      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-3 py-4 sm:px-4" aria-live="polite">
        {messages.map((m, i) => (
          <div key={m.id} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
            {(m.text || (m.role === "assistant" && !m.error && i === messages.length - 1 && busy)) && (
              <div
                className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed ${
                  m.role === "user"
                    ? "rounded-ee-sm bg-[var(--accent)] text-white"
                    : "rounded-es-sm bg-[var(--bubble)] text-[var(--fg)]"
                }`}
              >
                {m.text ? (
                  <RichText text={m.text} />
                ) : (
                  <span className="inline-flex gap-1 py-1" aria-label={t.thinking}>
                    <span className="h-2 w-2 animate-bounce rounded-full bg-[var(--muted)]" />
                    <span className="h-2 w-2 animate-bounce rounded-full bg-[var(--muted)] [animation-delay:150ms]" />
                    <span className="h-2 w-2 animate-bounce rounded-full bg-[var(--muted)] [animation-delay:300ms]" />
                  </span>
                )}
              </div>
            )}
            {m.products && m.products.length > 0 && (
              <div className="mt-2 flex w-full gap-2 overflow-x-auto pb-1">
                {m.products.map((p) => (
                  <ProductCard key={p.id} p={p} lang={lang} onAsk={send} />
                ))}
              </div>
            )}
            {m.leadSaved && (
              <div className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                ✓ {t.leadSaved}
              </div>
            )}
            {m.handoff && (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm">
                <span>{t.handoff}:</span>
                <a
                  className="rounded-lg bg-emerald-600 px-3 py-1 font-medium text-white hover:bg-emerald-700"
                  href={`https://wa.me/${m.handoff.whatsapp.replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t.whatsapp}
                </a>
                <a
                  className="rounded-lg border border-[var(--border)] px-3 py-1 font-medium hover:border-[var(--accent)]"
                  href={`tel:${m.handoff.phone}`}
                >
                  {t.call} <bdi dir="ltr">{m.handoff.phone}</bdi>
                </a>
              </div>
            )}
            {m.error && (
              <div className="mt-1 flex items-center gap-2 text-sm text-rose-600">
                <span>{t.errors[m.error] ?? t.errors.unknown}</span>
                {m.error !== "refusal" && i === messages.length - 1 && !busy && (
                  <button type="button" onClick={retry} className="underline">
                    {t.retry}
                  </button>
                )}
              </div>
            )}
          </div>
        ))}

        {busy && status && <div className="text-start text-xs text-[var(--muted)]">{t.status[status] ?? t.thinking}</div>}

        {showSuggestions && (
          <div className="flex flex-wrap gap-2 pt-2">
            {t.suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => send(s)}
                className="rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-sm hover:border-[var(--accent)]"
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      <form
        className="border-t border-[var(--border)] bg-[var(--card)] p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(input);
              }
            }}
            rows={1}
            maxLength={2000}
            placeholder={t.placeholder}
            aria-label={t.placeholder}
            className="max-h-32 min-h-[44px] flex-1 resize-none rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-[15px] focus:border-[var(--accent)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="h-11 rounded-xl bg-[var(--accent)] px-4 font-medium text-white transition disabled:opacity-40"
          >
            {t.send}
          </button>
        </div>
        <p className="mt-2 text-center text-[11px] text-[var(--muted)]">{t.poweredBy}</p>
      </form>
    </div>
  );
}
