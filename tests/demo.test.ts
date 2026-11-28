import { describe, expect, it } from "vitest";
import type { ChatEvent } from "@/lib/agent";
import { runDemo } from "@/lib/demo";

async function reply(text: string, language: "ar" | "en" = "ar") {
  const events: ChatEvent[] = [];
  for await (const e of runDemo([{ role: "user", content: text }], { language })) events.push(e);
  return {
    text: events.flatMap((e) => (e.type === "text" ? [e.text] : [])).join(""),
    products: events.flatMap((e) => (e.type === "products" ? e.items.map((p) => p.id) : [])),
    handoff: events.some((e) => e.type === "handoff"),
  };
}

describe("demo mode", () => {
  it("greets in English and Arabic without searching", async () => {
    for (const [msg, lang] of [["hi", "en"], ["Hello", "en"], ["السلام عليكم", "ar"], ["هلا", "ar"], ["صباح الخير", "ar"]] as const) {
      const r = await reply(msg, lang);
      expect(r.text).toContain(lang === "ar" ? "سارة" : "Sara");
      expect(r.products).toEqual([]);
    }
  });

  it("answers hello plus how-are-you with both", async () => {
    const r = await reply("هلا، كيف حالك؟");
    expect(r.text).toContain("سارة");
    expect(r.text).toContain("بخير");
    expect(r.products).toEqual([]);
  });

  it("answers small talk without showing products", async () => {
    const r = await reply("كيف حالك اليوم");
    expect(r.text).toContain("بخير");
    expect(r.products).toEqual([]);
  });

  it("replies in the language the customer wrote in", async () => {
    expect((await reply("hello", "ar")).text).toContain("Sara");
    expect((await reply("مرحبا", "en")).text).toContain("سارة");
  });

  it("greets and searches in one message", async () => {
    const r = await reply("hi, I need a laptop", "en");
    expect(r.text).toMatch(/^Hello! Sara here/);
    expect(r.products).toContain("hp-15-i5");
  });

  it("respects a price cap written in Arabic digits", async () => {
    const r = await reply("لابتوب تحت ٣٠٠٠");
    expect(r.products).toEqual(["hp-15-i5"]);
  });

  it("describes one product when the customer taps its card", async () => {
    const r = await reply("Tell me more about the Lenovo Legion 5 RTX 5060", "en");
    expect(r.products).toEqual(["lenovo-legion-5-rtx5060"]);
    expect(r.text).toContain("Only 4 left");
  });

  it("shows audio products for سماعات, not phones", async () => {
    const r = await reply("عندكم سماعات؟");
    expect(r.products.sort()).toEqual(["airpods-pro-3", "sony-wh1000xm6"]);
    expect(r.text).toContain("خيارين");
  });

  it("answers payment questions and hands off to a person", async () => {
    expect((await reply("وش طرق الدفع والتقسيط؟")).text).toContain("تابي");
    expect((await reply("أبي أكلم موظف")).handoff).toBe(true);
  });
});
