import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { beforeEach, describe, expect, it } from "vitest";
import { runChat, type ChatEvent } from "@/lib/agent";

type Block = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown };
interface Scripted {
  blocks: Block[];
  stop_reason: string;
}

/** A stand-in for client.beta.messages.stream that replays scripted replies. */
function fakeClient(script: Scripted[]) {
  const requests: { messages: unknown[] }[] = [];
  const stream = (params: { messages: unknown[] }) => {
    requests.push(structuredClone(params));
    const reply = script.shift();
    if (!reply) throw new Error("no more scripted replies");
    const events = reply.blocks.flatMap((b, index): Record<string, unknown>[] =>
      b.type === "text"
        ? [
            { type: "content_block_start", index, content_block: { type: "text", text: "" } },
            { type: "content_block_delta", index, delta: { type: "text_delta", text: b.text } },
          ]
        : [{ type: "content_block_start", index, content_block: { ...b, input: {} } }],
    );
    return {
      async *[Symbol.asyncIterator]() {
        yield* events;
      },
      finalMessage: async () => ({ role: "assistant", content: reply.blocks, stop_reason: reply.stop_reason }),
    };
  };
  return { client: { beta: { messages: { stream } } } as never, requests };
}

async function collect(gen: AsyncGenerator<ChatEvent>) {
  const out: ChatEvent[] = [];
  for await (const e of gen) out.push(e);
  return out;
}

const ctx = { sessionId: "session-abcdef", language: "ar" };

beforeEach(() => {
  process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "agent-"));
});

describe("runChat", () => {
  it("runs a tool, feeds the result back, and streams the final answer", async () => {
    const { client, requests } = fakeClient([
      {
        blocks: [
          { type: "text", text: "لحظة أبحث لك. " },
          { type: "tool_use", id: "tu_1", name: "search_products", input: { query: "لابتوب", max_price: 3000 } },
        ],
        stop_reason: "tool_use",
      },
      { blocks: [{ type: "text", text: "أنصحك بـ HP 15." }], stop_reason: "end_turn" },
    ]);

    const events = await collect(runChat([{ role: "user", content: "أبي لابتوب بأقل من 3000" }], ctx, client));

    expect(events.map((e) => e.type)).toEqual(["text", "status", "products", "text"]);
    const products = events.find((e) => e.type === "products");
    expect(products && "items" in products && products.items.map((p) => p.id)).toEqual(["hp-15-i5"]);

    // Second request carries the assistant tool call and the tool result.
    expect(requests).toHaveLength(2);
    const second = requests[1].messages as { role: string; content: unknown }[];
    expect(second).toHaveLength(3);
    expect(second[2].role).toBe("user");
    expect((second[2].content as { type: string; tool_use_id: string }[])[0]).toMatchObject({
      type: "tool_result",
      tool_use_id: "tu_1",
    });
  });

  it("reports a refusal as an error event", async () => {
    const { client } = fakeClient([{ blocks: [], stop_reason: "refusal" }]);
    const events = await collect(runChat([{ role: "user", content: "..." }], ctx, client));
    expect(events).toEqual([{ type: "error", message: "refusal" }]);
  });

  it("stops after a plain answer without calling tools", async () => {
    const { client, requests } = fakeClient([{ blocks: [{ type: "text", text: "Hello!" }], stop_reason: "end_turn" }]);
    const events = await collect(runChat([{ role: "user", content: "hi" }], ctx, client));
    expect(events).toEqual([{ type: "text", text: "Hello!" }]);
    expect(requests).toHaveLength(1);
  });

  it("reports an error instead of an empty reply when Claude never stops calling tools", async () => {
    const toolTurn = {
      blocks: [{ type: "tool_use" as const, id: "tu", name: "search_products", input: { query: "x" } }],
      stop_reason: "tool_use",
    };
    const { client } = fakeClient(Array.from({ length: 6 }, () => structuredClone(toolTurn)));
    const events = await collect(runChat([{ role: "user", content: "hi" }], ctx, client));
    expect(events.at(-1)).toEqual({ type: "error", message: "unknown" });
  });
});
