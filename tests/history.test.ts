import { describe, expect, it } from "vitest";
import { toApiHistory, type Message } from "@/lib/history";

const m = (id: string, role: Message["role"], text: string, extra: Partial<Message> = {}): Message => ({
  id,
  role,
  text,
  ...extra,
});

describe("toApiHistory", () => {
  it("drops the greeting and starts with the customer", () => {
    const out = toApiHistory([m("g", "assistant", "أهلاً", { greeting: true }), m("1", "user", "مرحبا")]);
    expect(out).toEqual([{ role: "user", content: "مرحبا" }]);
  });

  it("drops questions whose reply failed, so they aren't re-sent", () => {
    const out = toApiHistory([
      m("1", "user", "سؤال فشل"),
      m("2", "assistant", "", { error: "config" }),
      m("3", "user", "سؤال فشل ثاني"),
      m("4", "assistant", "نص جزئي", { error: "unknown" }),
      m("5", "user", "سؤال جديد"),
    ]);
    expect(out).toEqual([{ role: "user", content: "سؤال جديد" }]);
  });

  it("keeps successful turns in order", () => {
    const out = toApiHistory([m("1", "user", "hi"), m("2", "assistant", "hello"), m("3", "user", "price?")]);
    expect(out.map((x) => x.role)).toEqual(["user", "assistant", "user"]);
  });
});
