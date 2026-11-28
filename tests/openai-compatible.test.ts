import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { beforeEach, describe, expect, it } from "vitest";
import type { ChatEvent } from "@/lib/agent";
import { aiConfig } from "@/lib/ai/config";
import { classifyError } from "@/lib/ai/errors";
import { ProviderError, runChatCompatible } from "@/lib/ai/openaiCompatible";

const cfg = aiConfig({ AI_PROVIDER: "openai", AI_API_KEY: "sk-test", AI_MODEL: "test-model" });
const ctx = { sessionId: "session-abcdef", language: "ar" };

/** A Server-Sent Events body like the one Chat Completions streams. */
function sse(chunks: unknown[]): Response {
  const body = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
  return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
}

function fakeFetch(replies: Response[]) {
  const requests: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    requests.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    const r = replies.shift();
    if (!r) throw new Error("no more replies");
    return r;
  }) as unknown as typeof fetch;
  return { fn, requests };
}

async function collect(gen: AsyncGenerator<ChatEvent>) {
  const out: ChatEvent[] = [];
  for await (const e of gen) out.push(e);
  return out;
}

beforeEach(() => {
  process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "compat-"));
});

describe("runChatCompatible", () => {
  it("streams a tool call split across chunks, runs it, and streams the answer", async () => {
    const { fn, requests } = fakeFetch([
      sse([
        { choices: [{ delta: { content: "لحظة أبحث لك. " } }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, id: "call_1", function: { name: "search_products", arguments: '{"query":"لابتوب",' } }] } }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"max_price":3000}' } }] } }] },
        { choices: [{ delta: {}, finish_reason: "tool_calls" }] },
      ]),
      sse([{ choices: [{ delta: { content: "أنصحك بـ HP 15." }, finish_reason: "stop" }] }]),
    ]);

    const events = await collect(runChatCompatible([{ role: "user", content: "لابتوب تحت 3000" }], ctx, cfg, fn));

    expect(events.filter((e) => e.type === "text").map((e) => (e as { text: string }).text).join("")).toBe(
      "لحظة أبحث لك. أنصحك بـ HP 15.",
    );
    expect(events.find((e) => e.type === "status")).toEqual({ type: "status", tool: "search_products" });
    const products = events.find((e) => e.type === "products") as { items: { id: string }[] };
    expect(products.items.map((p) => p.id)).toEqual(["hp-15-i5"]);

    expect(requests[0].url).toBe("https://api.openai.com/v1/chat/completions");
    expect(requests[0].headers.Authorization).toBe("Bearer sk-test");
    expect(requests[0].body).toMatchObject({ model: "test-model", stream: true });
    const tools = requests[0].body.tools as { function: { name: string } }[];
    expect(tools.map((t) => t.function.name)).toEqual(["search_products", "get_product_details", "save_lead", "request_human"]);

    // Second request carries the assistant's tool call and the tool result.
    const msgs = requests[1].body.messages as { role: string; tool_call_id?: string; tool_calls?: unknown[] }[];
    expect(msgs[0].role).toBe("system");
    expect(msgs.at(-2)).toMatchObject({ role: "assistant", tool_calls: [{ id: "call_1" }] });
    expect(msgs.at(-1)).toMatchObject({ role: "tool", tool_call_id: "call_1" });
  });

  it("returns a tool error to the model when its arguments aren't valid JSON", async () => {
    const { fn, requests } = fakeFetch([
      sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "search_products", arguments: "{oops" } }] }, finish_reason: "tool_calls" }] }]),
      sse([{ choices: [{ delta: { content: "تمام" }, finish_reason: "stop" }] }]),
    ]);
    await collect(runChatCompatible([{ role: "user", content: "x" }], ctx, cfg, fn));
    const last = (requests[1].body.messages as { role: string; content: string }[]).at(-1)!;
    expect(last.role).toBe("tool");
    expect(last.content).toMatch(/not valid JSON/);
  });

  it("turns HTTP errors into structured provider errors", async () => {
    const { fn } = fakeFetch([
      new Response(JSON.stringify({ error: { message: "Incorrect API key", code: "invalid_api_key" } }), { status: 401 }),
    ]);
    await expect(collect(runChatCompatible([{ role: "user", content: "hi" }], ctx, cfg, fn))).rejects.toMatchObject({
      status: 401,
      code: "invalid_api_key",
    });
  });
});

describe("classifyError", () => {
  const err = (status: number, code: string | undefined, message: string) => new ProviderError("OpenAI", status, code, message);

  it("reports key, credit and model problems as setup errors with a hint", () => {
    expect(classifyError(err(401, "invalid_api_key", "bad key"), cfg, false)).toMatchObject({ code: "config", hint: /rejected the API key/ });
    expect(classifyError(err(429, "insufficient_quota", "You exceeded your current quota"), cfg, false)).toMatchObject({
      code: "config",
      hint: /no credit/,
    });
    expect(classifyError(err(402, undefined, "Payment required"), cfg, false).code).toBe("config");
    expect(classifyError(err(404, "model_not_found", "The model does not exist"), cfg, false)).toMatchObject({
      code: "config",
      hint: /AI_MODEL/,
    });
  });

  it("reports rate limits and outages as busy", () => {
    expect(classifyError(err(429, "rate_limit_exceeded", "Slow down"), cfg, false).code).toBe("busy");
    expect(classifyError(err(503, undefined, "overloaded"), cfg, false).code).toBe("busy");
    expect(classifyError(new TypeError("fetch failed"), cfg, false)).toMatchObject({ code: "busy", hint: /Couldn't reach/ });
  });
});
