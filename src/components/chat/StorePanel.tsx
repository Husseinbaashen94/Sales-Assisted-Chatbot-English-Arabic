import type { Lang, Localized } from "@/lib/catalog";
import { strings } from "@/lib/i18n";
import { HighlightIcon, WhatsAppIcon } from "./Icons";

export interface StoreInfo {
  name: Localized;
  shortName: Localized;
  assistantName: Localized;
  description: Localized;
  highlights: (Localized & { icon: string })[];
  whatsapp: string;
}

/** The store's side of the page on wide screens: who you're talking to, and the facts customers ask first. */
export default function StorePanel({ store, lang }: { store: StoreInfo; lang: Lang }) {
  const t = strings[lang];
  return (
    <aside className="relative hidden w-[23rem] shrink-0 flex-col overflow-hidden bg-[var(--ink)] p-10 text-[var(--on-ink)] lg:flex xl:w-[27rem]">
      {/* The lamp: one soft pool of light behind the store's name. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 start-[-6rem] h-[26rem] w-[26rem] rounded-full opacity-60 blur-3xl"
        style={{ background: "radial-gradient(circle, color-mix(in srgb, var(--noor) 55%, transparent), transparent 65%)" }}
      />
      <div className="relative">
        <div
          className="text-[7.5rem] leading-[0.9] font-bold text-[var(--noor)]"
          style={{ textShadow: "0 0 48px color-mix(in srgb, var(--noor) 45%, transparent)" }}
        >
          {store.shortName[lang]}
        </div>
        <h1 className="mt-6 text-xl font-medium">{store.name[lang]}</h1>
        <p className="mt-3 max-w-[30ch] text-[15px] leading-relaxed text-[var(--on-ink-muted)]">
          {t.panelLead(store.assistantName[lang])}
        </p>
      </div>

      <ul className="relative mt-auto space-y-4 pt-10 text-sm leading-relaxed">
        {store.highlights.map((h) => (
          <li key={h.icon} className="flex gap-3">
            <HighlightIcon name={h.icon} className="mt-0.5 shrink-0 text-lg text-[var(--noor)]" />
            <span className="text-[var(--on-ink)]/90">{h[lang]}</span>
          </li>
        ))}
      </ul>

      <a
        href={`https://wa.me/${store.whatsapp.replace(/\D/g, "")}`}
        target="_blank"
        rel="noopener noreferrer"
        className="relative mt-8 flex items-center gap-2 border-t border-white/10 pt-6 text-sm text-[var(--on-ink-muted)] hover:text-[var(--on-ink)]"
      >
        <WhatsAppIcon className="text-lg" />
        <span>{t.preferPerson}</span>
        <span className="text-[var(--on-ink)] underline decoration-white/30 underline-offset-4">{t.whatsapp}</span>
      </a>
    </aside>
  );
}
