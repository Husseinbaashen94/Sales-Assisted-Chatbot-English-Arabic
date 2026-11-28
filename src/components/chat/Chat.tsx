"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Lang, Localized } from "@/lib/catalog";
import type { ChatEvent } from "@/lib/agent";
import { strings } from "@/lib/i18n";
import { toApiHistory, type Message } from "@/lib/history";
import ProductCard from "./ProductCard";
import RichText from "./RichText";
import StorePanel, { type StoreInfo } from "./StorePanel";
import { AlertIcon, CheckIcon, PhoneCallIcon, RestartIcon, SendIcon, WhatsAppIcon } from "./Icons";

interface Props {
  store: StoreInfo;
  defaultLanguage: Lang;
  /** "page": full screen with the store panel on wide screens. "widget": chat only, for the embed iframe. */
  variant?: "page" | "widget";
  /** No API key: replies come from the rule-based demo, and the footer says so. */
  demo?: boolean;
}

const STORAGE_KEY = "sales-chat-v1";

type Saved = { sessionId: string; lang: Lang; messages: Message[] };

function uid(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function loadSaved(): Saved | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function save(state: Saved) {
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

/** Read the NDJSON stream from /api/chat, one event per line. */
async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader();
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
      if (line) yield JSON.parse(line) as ChatEvent;
    }
  }
}

function Avatar({ name, working, size = "md" }: { name: string; working?: boolean; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full bg-[var(--noor)] font-semibold text-[var(--ink)] ${
        size === "md" ? "h-10 w-10 text-base" : "h-7 w-7 text-xs"
      } ${working ? "noor-working" : ""}`}
    >
      {name.charAt(0)}
    </span>
  );
}

export default function Chat({ store, defaultLanguage, variant = "page", demo = false }: Props) {
  const [lang, setLang] = useState<Lang>(defaultLanguage);
  const [sessionId, setSessionId] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const t = strings[lang];
  const assistant = store.assistantName[lang];

  // Restore the conversation after mount (localStorage is browser-only).
  useEffect(() => {
    const saved = loadSaved();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hydration from browser storage
    setSessionId(saved?.sessionId ?? uid());
    if (saved?.messages?.length) {
      setLang(saved.lang);
      setMessages(saved.messages);
    } else {
      setMessages([greetingFor(defaultLanguage, store.assistantName, store.name)]);
    }
  }, [defaultLanguage, store.assistantName, store.name]);

  useEffect(() => {
    if (sessionId && !busy) save({ sessionId, lang, messages });
  }, [sessionId, lang, messages, busy]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, status]);

  // Grow the composer with its text, up to max-h.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [input]);

  const updateLast = useCallback((fn: (m: Message) => Message) => {
    setMessages((prev) => [...prev.slice(0, -1), fn(prev[prev.length - 1])]);
  }, []);

  const send = useCallback(
    async (text: string, base: Message[] = messages) => {
      const content = text.trim();
      if (!content || busy || !sessionId) return;
      setInput("");
      setBusy(true);

      const history = [...base, { id: uid(), role: "user", text: content } satisfies Message];
      setMessages([...history, { id: uid(), role: "assistant", text: "" }]);

      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId, language: lang, messages: toApiHistory(history) }),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          updateLast((m) => ({ ...m, error: res.status === 429 ? "rate_limited" : "unknown" }));
          return;
        }
        for await (const event of readEvents(res.body)) {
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
    send(lastUser.text, messages.slice(0, messages.lastIndexOf(lastUser)));
  }, [messages, send]);

  const reset = () => {
    abortRef.current?.abort();
    setSessionId(uid());
    setMessages([greetingFor(lang, store.assistantName, store.name)]);
    setInput("");
    inputRef.current?.focus();
  };

  const toggleLang = () => {
    const next: Lang = lang === "ar" ? "en" : "ar";
    setLang(next);
    // Re-greet in the new language if the customer hasn't started chatting yet.
    if (messages.every((m) => m.greeting)) setMessages([greetingFor(next, store.assistantName, store.name)]);
  };

  const showStarters = messages.length > 0 && messages.every((m) => m.greeting);
  const isPage = variant === "page";

  return (
    <div dir={lang === "ar" ? "rtl" : "ltr"} lang={lang} className="flex h-full min-h-0 bg-[var(--bg)] text-[var(--fg)]">
      {isPage && <StorePanel store={store} lang={lang} />}

      <section className="flex min-w-0 flex-1 flex-col" aria-label={t.title}>
        <header className="flex items-center gap-3 border-b border-[var(--line)] bg-[var(--surface)] px-4 py-3 sm:px-6">
          <Avatar name={assistant} working={busy} />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="flex items-baseline gap-2">
              <span className="font-semibold">{assistant}</span>
              <span className="hidden truncate text-sm text-[var(--muted)] sm:inline">{t.role}</span>
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-xs text-[var(--muted)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--ok)]" />
              <span className="truncate">
                {t.online}
                <span className={isPage ? "lg:hidden" : ""}>
                  {lang === "ar" ? "، " : ", "}
                  {store.name[lang]}
                </span>
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={toggleLang}
            lang={lang === "ar" ? "en" : "ar"}
            aria-label={t.switchLang}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--line)] text-sm leading-none hover:border-[var(--ink-2)] sm:w-auto sm:px-3.5"
          >
            {/*
              Optical centering for the Arabic labels, measured in Readex Pro at line-height 1:
              ع is mostly tail, so its ink sits 0.36em below the box middle; العربية has tall
              letters that balance it, so it is only 0.1em low. Latin labels need no shift.
            */}
            <span className={`hidden leading-none sm:block ${lang === "en" ? "-translate-y-[0.1em]" : ""}`}>
              {t.switchLang}
            </span>
            <span
              className={`block leading-none sm:hidden ${lang === "en" ? "-translate-y-[0.36em] text-base/none" : ""}`}
              aria-hidden
            >
              {t.switchLangShort}
            </span>
          </button>
          <button
            type="button"
            onClick={reset}
            title={t.newChat}
            aria-label={t.newChat}
            className="grid h-9 w-9 place-items-center rounded-full text-lg text-[var(--muted)] hover:bg-[var(--sunken)] hover:text-[var(--fg)]"
          >
            <RestartIcon />
          </button>
        </header>

        <div ref={scrollRef} className="scroll-quiet flex-1 overflow-y-auto" aria-live="polite">
          <div className={`mx-auto flex w-full flex-col gap-5 px-4 py-6 ${isPage ? "max-w-3xl sm:px-6" : ""}`}>
            {messages.map((m, i) => {
              const isLast = i === messages.length - 1;
              const waiting = m.role === "assistant" && !m.text && !m.error && isLast && busy;
              if (m.role === "user") {
                return (
                  <div key={m.id} className="flex justify-end">
                    <div
                      className="max-w-[85%] rounded-3xl rounded-ee-md bg-[var(--ink)] px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap text-[var(--on-ink)] sm:max-w-[75%]">
                      <div dir="auto">{m.text}</div>
                    </div>
                  </div>
                );
              }
              return (
                <div key={m.id} className="flex gap-3">
                  <Avatar name={assistant} size="sm" working={waiting} />
                  <div className="flex min-w-0 flex-1 flex-col items-start gap-2.5">
                    {(m.text || waiting) && (
                      <div
                        className="max-w-[92%] rounded-3xl rounded-ss-md border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-[15px] leading-[1.75] sm:max-w-[85%]">
                        {m.text ? (
                          <div dir="auto">
                            <RichText text={m.text} />
                          </div>
                        ) : (
                          <span className="flex items-center gap-2 text-sm text-[var(--muted)]">
                            <span className="flex gap-1" aria-hidden>
                              <span className="typing-dot h-1.5 w-1.5 rounded-full bg-current" />
                              <span className="typing-dot h-1.5 w-1.5 rounded-full bg-current [animation-delay:.15s]" />
                              <span className="typing-dot h-1.5 w-1.5 rounded-full bg-current [animation-delay:.3s]" />
                            </span>
                            {(status && t.status[status]) || t.thinking(assistant)}
                          </span>
                        )}
                      </div>
                    )}

                    {m.products && m.products.length > 0 && (
                      <div className="scroll-quiet -mx-1 flex w-full snap-x gap-3 overflow-x-auto px-1 pb-2">
                        {m.products.map((p) => (
                          <ProductCard key={p.id} p={p} lang={lang} onAsk={send} disabled={busy} />
                        ))}
                      </div>
                    )}

                    {m.leadSaved && (
                      <div className="flex items-center gap-2 rounded-2xl bg-[var(--ok-soft)] px-3.5 py-2 text-sm text-[var(--ok)]">
                        <CheckIcon className="shrink-0 text-base" />
                        {t.leadSaved}
                      </div>
                    )}

                    {m.handoff && (
                      <div className="w-full max-w-sm rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3.5">
                        <div className="text-sm font-medium">{t.handoff}</div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <a
                            href={`https://wa.me/${m.handoff.whatsapp.replace(/\D/g, "")}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-2 rounded-full bg-[var(--whatsapp)] px-4 py-2 text-sm font-medium text-white hover:brightness-110"
                          >
                            <WhatsAppIcon className="text-base" />
                            {t.whatsapp}
                          </a>
                          <a
                            href={`tel:${m.handoff.phone}`}
                            className="flex items-center gap-2 rounded-full border border-[var(--line)] px-4 py-2 text-sm font-medium hover:border-[var(--ink-2)]"
                          >
                            <PhoneCallIcon className="text-base" />
                            {t.call} <bdi dir="ltr">{m.handoff.phone}</bdi>
                          </a>
                        </div>
                      </div>
                    )}

                    {m.error && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-[var(--bad-soft)] px-3.5 py-2 text-sm text-[var(--bad)]">
                        <span className="flex items-center gap-2">
                          <AlertIcon className="shrink-0 text-base" />
                          {t.errors[m.error] ?? t.errors.unknown}
                        </span>
                        {m.error !== "refusal" && m.error !== "config" && isLast && !busy && (
                          <button type="button" onClick={retry} className="font-medium underline underline-offset-4">
                            {t.retry}
                          </button>
                        )}
                      </div>
                    )}

                    {m.greeting && showStarters && (
                      <div className="mt-1 w-full">
                        <div className="mb-2 text-xs text-[var(--muted)]">{t.starters}</div>
                        <div className="flex flex-wrap gap-2">
                          {t.suggestions.map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => send(s)}
                              className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2 text-sm hover:border-[var(--ink-2)]"
                            >
                              {s}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <form
          className="bg-[var(--bg)] px-3 pt-2 pb-3 sm:px-6"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <div className={`mx-auto ${isPage ? "max-w-3xl" : ""}`}>
            <div className="flex items-end gap-2 rounded-[1.6rem] border border-[var(--line)] bg-[var(--surface)] p-1.5 ps-4 focus-within:border-[var(--ink-2)]">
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
                className="max-h-36 min-h-10 flex-1 resize-none bg-transparent py-2 text-[15px] leading-relaxed outline-none placeholder:text-[var(--muted)] focus-visible:outline-none"
              />
              <button
                type="submit"
                disabled={busy || !input.trim()}
                aria-label={t.send}
                title={t.send}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--ink)] text-lg text-[var(--on-ink)] transition-opacity disabled:opacity-30"
              >
                <SendIcon className={lang === "ar" ? "-scale-x-100" : ""} />
              </button>
            </div>
            <p className="mt-2 text-center text-[11px] text-[var(--muted)]">{demo ? t.demoNote : t.poweredBy}</p>
          </div>
        </form>
      </section>
    </div>
  );
}
