import type { Lang, ProductSummary } from "@/lib/catalog";
import { strings } from "@/lib/i18n";
import { CategoryIcon } from "./Icons";

export function formatPrice(n: number, lang: Lang) {
  return `${n.toLocaleString("en-US")} ${strings[lang].currency}`;
}

export default function ProductCard({
  p,
  lang,
  onAsk,
  disabled,
}: {
  p: ProductSummary;
  lang: Lang;
  onAsk: (q: string) => void;
  disabled?: boolean;
}) {
  const t = strings[lang];
  const onSale = p.salePrice !== null && p.salePrice < p.price;
  const stock = !p.inStock
    ? { label: t.outOfStock, color: "var(--bad)" }
    : p.stockLeft
      ? { label: t.lowStock(p.stockLeft), color: "var(--noor-text)" }
      : { label: t.inStock, color: "var(--ok)" };

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onAsk(t.askAbout(p.name[lang]))}
      className="group flex w-52 shrink-0 snap-start flex-col rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 text-start transition-colors hover:border-[var(--ink-2)] disabled:cursor-not-allowed disabled:opacity-60"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--sunken)] text-xl text-[var(--ink-2)] dark:text-[var(--on-ink-muted)]">
          <CategoryIcon category={p.category} />
        </span>
        {onSale && (
          <span className="rounded-full bg-[var(--noor-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--noor-text)]">
            {t.sale}
          </span>
        )}
      </div>
      <div className="mt-3 text-xs text-[var(--muted)]">{p.brand}</div>
      <div className="mt-0.5 line-clamp-2 min-h-[2.6em] text-sm leading-snug font-medium">{p.name[lang]}</div>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-2">
        <span className="text-base font-semibold text-[var(--fg)]">{formatPrice(onSale ? p.salePrice! : p.price, lang)}</span>
        {onSale && <span className="text-xs text-[var(--muted)] line-through">{formatPrice(p.price, lang)}</span>}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--line)] pt-2 text-xs">
        <span className="flex items-center gap-1.5" style={{ color: stock.color }}>
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: stock.color }} />
          {stock.label}
        </span>
        <span className="text-[var(--muted)] group-hover:text-[var(--fg)]">{t.details}</span>
      </div>
    </button>
  );
}
