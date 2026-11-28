/**
 * Demo mode: a rule-based stand-in for the AI, used when no AI provider API key is set.
 * It answers greetings, thanks, store policies, "talk to a person", and product searches
 * from the real catalog, so the whole UI can be tried without an API key or credit.
 * It does not understand free-form questions; those get a short "here's what I can do".
 */
import type { ChatEvent, ChatTurn } from "./agent";
import { aiConfig, hasCredentials } from "./ai/config";
import { business, normalize, productSummary, searchProducts, type Lang } from "./catalog";
import { normalizeDigits } from "./tools";

/** On when DEMO_MODE=1, or when no AI provider key is configured (unless DEMO_MODE=0). */
export function isDemoMode(): boolean {
  if (process.env.DEMO_MODE === "1") return true;
  if (process.env.DEMO_MODE === "0") return false;
  try {
    return !hasCredentials(aiConfig());
  } catch {
    return false; // a broken AI_PROVIDER is a setup error, reported by the chat route
  }
}

type Intent = "greeting" | "howAreYou" | "thanks" | "human" | "delivery" | "payment" | "warranty" | "hours" | "products";

/** Words that signal each intent, already in normalize() form (ة→ه, أ→ا, ى→ي). */
const keywords: Record<Exclude<Intent, "products">, string[]> = {
  greeting: ["hi", "hello", "hey", "salam", "مرحبا", "مرحبه", "هلا", "اهلا", "السلام", "سلام", "هاي", "صباح", "مساء", "مسا", "good morning", "good evening", "عليكم", "وعليكم", "الخير", "النور"],
  howAreYou: ["كيف حالك", "كيفك", "شلونك", "كيف الحال", "علومك", "how are you", "how r u", "hows it going", "how is it going"],
  thanks: ["شكرا", "مشكور", "يعطيك العافيه", "thanks", "thank you", "thx"],
  human: ["موظف", "شخص", "انسان", "بشري", "خدمه العملاء", "اكلم احد", "human", "person", "agent", "representative", "someone"],
  delivery: ["توصيل", "شحن", "يوصل", "delivery", "shipping", "deliver", "ship"],
  payment: ["دفع", "تقسيط", "تابي", "تمارا", "مدى", "فيزا", "payment", "pay", "installment", "instalment", "tabby", "tamara"],
  warranty: ["ضمان", "كفاله", "استرجاع", "ارجاع", "warranty", "guarantee", "return", "refund"],
  hours: ["دوام", "تفتحون", "تقفلون", "ساعات العمل", "مواعيد", "hours", "open", "close"],
};

/** Filler words that would otherwise match product descriptions. */
const stopwords = new Set(
  "اعرف اكثر عن تفاصيل more about tell details ابغي ابي ابا اريد ودي عندكم عندك فيه في من الي على عن مع او و هل كم وش ايش شو بكم سعر ابحث تحت اقل اكثر حدود ميزانيتي ريال لو سمحت ممكن ابغا want need looking for have you do the a an under below than with and or price sar please is any some show me i".split(
    " ",
  ),
);

function hasAny(text: string, words: string[]): boolean {
  const padded = ` ${text} `;
  return words.some((w) => padded.includes(` ${w} `) || (w.length >= 4 && text.includes(w)));
}

function detect(text: string): Intent[] {
  const found = (Object.keys(keywords) as (keyof typeof keywords)[]).filter((k) => hasAny(text, keywords[k]));
  return found.length ? found : ["products"];
}

const copy = {
  ar: {
    greeting: (a: string, s: string) =>
      `هلا والله! أنا ${a} من ${s} 👋\nقل لي وش تدور عليه، مثلاً «جوال كاميرته قوية» أو «لابتوب تحت 3000»، وأطلع لك الخيارات.`,
    howAreYou: "الحمد لله بخير، تسلم على السؤال! وش أقدر أساعدك فيه اليوم؟",
    thanks: "العفو، بالخدمة دايماً! إذا احتجت شي ثاني أنا موجودة.",
    human: "أكيد، تقدر تكلم فريق المبيعات مباشرة من هنا:",
    found: (n: number) => (n === 1 ? "لقيت لك هذا المنتج:" : n === 2 ? "لقيت لك خيارين:" : `لقيت لك ${n} خيارات:`),
    hello: (a: string) => `هلا والله! معك ${a} 👋`,
    outOfStock: "غير متوفر حالياً",
    onSale: (was: string) => `عرض، كان ${was}`,
    pick: "اضغط على أي منتج عشان أعطيك تفاصيله.",
    notFound:
      "ما لقيت منتج يطابق طلبك. جرب تكتب نوع الجهاز، مثل «جوال» أو «لابتوب» أو «سماعات» أو «ساعة».",
    priceLabel: "السعر:",
    available: "متوفر الحين ويوصلك بسرعة.",
    fewLeft: (n: number) => `باقي ${n} قطع بس.`,
    unavailable: "للأسف غير متوفر حالياً، أقدر أقترح لك بديل.",
    currency: "ر.س",
  },
  en: {
    greeting: (a: string, s: string) =>
      `Hello! I'm ${a} from ${s} 👋\nTell me what you're looking for, like "a phone with a great camera" or "a laptop under 3000", and I'll pull up options.`,
    howAreYou: "I'm doing well, thanks for asking! What can I help you find today?",
    thanks: "You're welcome! I'm here if you need anything else.",
    human: "Of course. You can reach our sales team directly here:",
    found: (n: number) => (n === 1 ? "Here's one that matches:" : `Here are ${n} options:`),
    hello: (a: string) => `Hello! ${a} here 👋`,
    outOfStock: "out of stock",
    onSale: (was: string) => `on sale, was ${was}`,
    pick: "Tap any product and I'll give you the details.",
    notFound: `I couldn't find a match. Try naming the type of device, like "phone", "laptop", "headphones" or "watch".`,
    priceLabel: "Price:",
    available: "In stock and ready to ship.",
    fewLeft: (n: number) => `Only ${n} left.`,
    unavailable: "Sadly out of stock right now; I can suggest an alternative.",
    currency: "SAR",
  },
};

const specLabels: Record<string, Record<Lang, string>> = {
  storage: { ar: "التخزين", en: "Storage" },
  ram: { ar: "الذاكرة", en: "Memory" },
  screen: { ar: "الشاشة", en: "Screen" },
  size: { ar: "المقاس", en: "Size" },
  gpu: { ar: "كرت الشاشة", en: "Graphics" },
  battery: { ar: "البطارية", en: "Battery" },
  coverage: { ar: "التغطية", en: "Coverage" },
  warranty: { ar: "الضمان", en: "Warranty" },
};

const highlight = (icon: string, lang: Lang) => business.highlights.find((h) => h.icon === icon)?.[lang] ?? "";

const policyIcon = { delivery: "truck", payment: "card", warranty: "shield", hours: "clock" } as const;

const price = (n: number, lang: Lang) => `${n.toLocaleString("en-US")} ${copy[lang].currency}`;

const smallTalk = new Set(
  [...keywords.greeting, ...keywords.howAreYou, ...keywords.thanks, "اليوم", "today", "there"].flatMap((w) => w.split(" ")),
);

/** What's left of the message after greetings, thanks, filler words and numbers. */
function searchTerms(text: string): string {
  return text
    .split(" ")
    .filter((w) => w.length >= 2 && !stopwords.has(w) && !smallTalk.has(w) && !/^\d+$/.test(w))
    .join(" ");
}

function productReply(text: string, lang: Lang): { text: string; event?: ChatEvent } {
  const c = copy[lang];
  // A number is a budget only when the customer says so ("under 3000", "ميزانيتي 5000"),
  // not when it's part of a product name like "RTX 5060".
  const budgetCue = /(تحت|اقل|حدود|ميزانيتي|ميزانيه|بحدود|ريال|under|below|less than|budget|max|sar|up to)/.test(text);
  const numbers = budgetCue ? (text.match(/\d{3,6}/g) ?? []).map(Number) : [];
  const maxPrice = numbers.length ? Math.max(...numbers) : undefined;
  const query = searchTerms(text);

  const found = searchProducts({ query: query || undefined, maxPrice, limit: 3 });
  if (!query && maxPrice === undefined) return { text: c.notFound };
  if (found.length === 0) return { text: c.notFound };

  // One clear match (e.g. the customer tapped a product card): describe it instead of listing it.
  if (found.length === 1) {
    const s = productSummary(found[0]);
    const sale = s.salePrice !== null && s.salePrice < s.price;
    const specs = Object.entries(s.specs).slice(0, 3);
    return {
      text: [
        `**${s.name[lang]}**`,
        s.description[lang],
        // Spec values are English; isolate them so "1 year Apple" keeps its order in Arabic text.
        ...specs.map(([k, v]) => `- ${specLabels[k]?.[lang] ?? k}: ${lang === "ar" ? `\u2068${v}\u2069` : v}`),
        "",
        `${c.priceLabel} **${price(sale ? s.salePrice! : s.price, lang)}**${sale ? ` (${c.onSale(price(s.price, lang))})` : ""}. ${
          s.inStock ? (s.stockLeft ? c.fewLeft(s.stockLeft) : c.available) : c.unavailable
        }`,
      ].join("\n"),
      event: { type: "products", items: [s] },
    };
  }

  const lines = found.map((p) => {
    const s = productSummary(p);
    const sale = s.salePrice !== null && s.salePrice < s.price;
    const parts = [price(sale ? s.salePrice! : s.price, lang)];
    if (sale) parts.push(c.onSale(price(s.price, lang)));
    if (!s.inStock) parts.push(c.outOfStock);
    return `- **${s.name[lang]}**: ${parts.join(lang === "ar" ? "، " : ", ")}`;
  });
  return {
    text: `${c.found(found.length)}\n${lines.join("\n")}\n\n${c.pick}`,
    event: { type: "products", items: found.map(productSummary) },
  };
}

/** Stream the reply a few words at a time so it feels like the real thing. */
async function* typeOut(text: string): AsyncGenerator<ChatEvent> {
  const pieces = text.match(/\S+\s*/g) ?? [];
  for (let i = 0; i < pieces.length; i += 2) {
    yield { type: "text", text: pieces.slice(i, i + 2).join("") };
    await new Promise((r) => setTimeout(r, 35));
  }
}

export async function* runDemo(history: ChatTurn[], ctx: { language: string }): AsyncGenerator<ChatEvent> {
  const raw = history[history.length - 1]?.content ?? "";
  // Answer in the language the customer wrote in; fall back to the page language.
  const lang: Lang = /[\u0600-\u06FF]/.test(raw) ? "ar" : /[a-z]/i.test(raw) ? "en" : ctx.language === "en" ? "en" : "ar";
  const c = copy[lang];
  const text = normalize(normalizeDigits(raw));
  const intents = detect(text);
  // "Hi, I want a phone": greet and search.
  if (!intents.includes("products") && !intents.some((i) => i !== "greeting" && i !== "howAreYou" && i !== "thanks") && searchTerms(text)) {
    intents.push("products");
  }

  // A small pause before answering, like the real assistant thinking.
  await new Promise((r) => setTimeout(r, 400));

  const replies: string[] = [];
  let ui: ChatEvent | undefined;

  if (intents.includes("greeting")) {
    // If they already asked for something, keep the hello short and get to it.
    const asked = intents.some((i) => i !== "greeting" && i !== "thanks");
    replies.push(asked ? c.hello(business.assistantName[lang]) : c.greeting(business.assistantName[lang], business.name[lang]));
  }
  if (intents.includes("howAreYou")) replies.push(c.howAreYou);
  if (intents.includes("thanks")) replies.push(c.thanks);
  for (const k of ["delivery", "payment", "warranty", "hours"] as const) {
    if (intents.includes(k)) replies.push(highlight(policyIcon[k], lang));
  }
  if (intents.includes("human")) {
    replies.push(c.human);
    ui = { type: "handoff", whatsapp: business.contact.whatsapp, phone: business.contact.phone };
  }
  if (intents.includes("products")) {
    yield { type: "status", tool: "search_products" };
    await new Promise((r) => setTimeout(r, 500));
    const r = productReply(text, lang);
    replies.push(r.text);
    ui = r.event;
  }

  yield* typeOut(replies.join("\n\n"));
  if (ui) yield ui;
}
