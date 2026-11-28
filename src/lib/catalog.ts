import { z } from "zod";
import productsData from "../../data/products.json";
import businessData from "../../data/business.json";

export type Lang = "ar" | "en";
export type Localized = { ar: string; en: string };

export interface Product {
  id: string;
  name: Localized;
  category: string;
  brand: string;
  price: number;
  salePrice?: number;
  stock: number;
  tags: string[];
  description: Localized;
  specs?: Record<string, string>;
}

export type Business = typeof businessData;

const LocalizedSchema = z.object({ ar: z.string().min(1), en: z.string().min(1) });
const ProductSchema = z.object({
  id: z.string().min(1),
  name: LocalizedSchema,
  category: z.string().min(1),
  brand: z.string(),
  price: z.number().nonnegative(),
  salePrice: z.number().nonnegative().optional(),
  stock: z.number().int().nonnegative(),
  tags: z.array(z.string()),
  description: LocalizedSchema,
  specs: z.record(z.string(), z.string()).optional(),
});

// Validated at startup so a typo in data/products.json fails loudly, not mid-chat.
export const products: Product[] = z.array(ProductSchema).parse(productsData);
export const business: Business = businessData;

/**
 * Normalize Arabic and Latin text for matching: lowercase, strip diacritics and
 * tatweel, and fold letter variants customers type interchangeably
 * (أ/إ/آ → ا, ى → ي, ة → ه, ؤ → و, ئ → ي).
 */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Light Arabic stemming: drop the definite article (with و/ب prefixes), the
 * feminine plural ات and the ة/ه ending, so "السماعات", "سماعات" and "سماعة"
 * all reduce to "سماع". Runs on normalized text (ة already folded to ه).
 */
function stem(token: string): string {
  let t = token;
  if (t.length > 4 && (t.startsWith("وال") || t.startsWith("بال"))) t = t.slice(3);
  else if (t.length > 3 && t.startsWith("ال")) t = t.slice(2);
  if (t.length > 4 && t.endsWith("ات")) t = t.slice(0, -2);
  else if (t.length > 3 && t.endsWith("ه")) t = t.slice(0, -1);
  return t;
}

function tokens(text: string): string[] {
  return normalize(text).split(" ").filter(Boolean).map(stem);
}

export function effectivePrice(p: Product): number {
  return p.salePrice ?? p.price;
}

export interface SearchOptions {
  query?: string;
  category?: string;
  maxPrice?: number;
  minPrice?: number;
  inStockOnly?: boolean;
  limit?: number;
}

export function categories(): string[] {
  return [...new Set(products.map((p) => p.category))];
}

export function searchProducts(opts: SearchOptions): Product[] {
  const queryTokens = opts.query ? tokens(opts.query) : [];
  const limit = Math.min(Math.max(opts.limit ?? 5, 1), 10);

  const scored = products
    .filter((p) => !opts.category || p.category === opts.category)
    .filter((p) => opts.maxPrice === undefined || effectivePrice(p) <= opts.maxPrice)
    .filter((p) => opts.minPrice === undefined || effectivePrice(p) >= opts.minPrice)
    .filter((p) => !opts.inStockOnly || p.stock > 0)
    .map((p) => {
      if (queryTokens.length === 0) return { p, score: 1 };
      const haystack = new Set(
        tokens(
          [p.name.ar, p.name.en, p.brand, p.category, p.description.ar, p.description.en, ...p.tags].join(" "),
        ),
      );
      let score = 0;
      for (const q of queryTokens) {
        if (haystack.has(q)) score += 2;
        else if ([...haystack].some((h) => h.length >= 3 && q.length >= 3 && (h.includes(q) || q.includes(h)))) score += 1;
      }
      return { p, score };
    })
    .filter(({ score }) => score > 0);

  // Partial matches are a fallback: "headphones" contains "phones", but once something
  // matches a word outright, products that only matched part of a word are noise.
  const best = Math.max(0, ...scored.map(({ score }) => score));
  const ranked = scored
    .filter(({ score }) => queryTokens.length === 0 || score * 2 > best)
    .sort((a, b) => b.score - a.score || (b.p.stock > 0 ? 1 : 0) - (a.p.stock > 0 ? 1 : 0));

  return ranked.slice(0, limit).map(({ p }) => p);
}

export function getProduct(id: string): Product | undefined {
  return products.find((p) => p.id === id);
}

/** The compact view of a product handed to the model and to the UI cards. */
export function productSummary(p: Product) {
  return {
    id: p.id,
    name: p.name,
    brand: p.brand,
    category: p.category,
    price: p.price,
    salePrice: p.salePrice ?? null,
    currency: business.currency,
    inStock: p.stock > 0,
    stockLeft: p.stock > 0 && p.stock <= 5 ? p.stock : undefined,
    description: p.description,
    specs: p.specs ?? {},
  };
}

export type ProductSummary = ReturnType<typeof productSummary>;

/** What the chat UI shows about the store. */
export function storeInfo() {
  return {
    name: business.name,
    shortName: business.shortName,
    assistantName: business.assistantName,
    description: business.description,
    highlights: business.highlights,
    whatsapp: business.contact.whatsapp,
  };
}

export const defaultLanguage: Lang = business.defaultLanguage === "en" ? "en" : "ar";
