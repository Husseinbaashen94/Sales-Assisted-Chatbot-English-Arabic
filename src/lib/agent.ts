import Anthropic from "@anthropic-ai/sdk";
import { aiConfig, DEFAULT_ANTHROPIC_MODEL } from "./ai/config";
import { SYSTEM_PROMPT } from "./prompt";
import { runTool, toolDefinitions, type ToolContext, type UiEvent } from "./tools";

const MAX_TOOL_ROUNDS = 6;

/** Events streamed to the browser, one JSON object per line. */
export type ChatEvent =
  | { type: "text"; text: string }
  | { type: "status"; tool: string }
  | UiEvent
  | { type: "done" }
  | { type: "error"; message: string };

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

type StreamClient = Pick<Anthropic, "beta">;

let defaultClient: Anthropic | undefined;
function getClient(): Anthropic {
  // The key may come from AI_API_KEY as well as ANTHROPIC_API_KEY.
  defaultClient ??= new Anthropic({ apiKey: aiConfig().apiKey ?? null });
  return defaultClient;
}

/**
 * Run one customer turn with Claude (the Anthropic path; other providers use
 * ./ai/openaiCompatible.ts): stream the reply, execute any tool calls, and
 * loop until Claude answers without tools. Yields text deltas and UI events.
 */
export async function* runChat(
  history: ChatTurn[],
  ctx: ToolContext,
  client: StreamClient = getClient(),
  model: string = aiConfig().model ?? DEFAULT_ANTHROPIC_MODEL,
): AsyncGenerator<ChatEvent> {
  const messages: Anthropic.Beta.BetaMessageParam[] = history.map((t) => ({ role: t.role, content: t.content }));

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const stream = client.beta.messages.stream({
      model,
      max_tokens: 16000,
      // Chat replies are short and latency matters; low effort keeps them quick.
      output_config: { effort: "low" },
      // If a safety classifier declines, retry on a fallback model in the same call.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      cache_control: { type: "ephemeral" },
      system: SYSTEM_PROMPT,
      tools: toolDefinitions,
      messages,
    });

    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        yield { type: "text", text: event.delta.text };
      } else if (event.type === "content_block_start" && event.content_block.type === "tool_use") {
        yield { type: "status", tool: event.content_block.name };
      }
    }

    // Rejects on API errors, a dropped connection, or tool-input JSON that
    // can't be parsed; the route turns that into an error event and the
    // customer can resend. (Re-issuing here would duplicate streamed text.)
    const message = await stream.finalMessage();

    if (message.stop_reason === "refusal") {
      yield { type: "error", message: "refusal" };
      return;
    }

    const toolUses = message.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (message.stop_reason !== "tool_use" || toolUses.length === 0) return;

    messages.push({ role: "assistant", content: message.content });

    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const call of toolUses) {
      const outcome = await runTool(call.name, call.input, ctx);
      if (outcome.ui) yield outcome.ui;
      results.push({
        type: "tool_result",
        tool_use_id: call.id,
        content: outcome.content,
        is_error: outcome.isError,
      });
    }
    messages.push({ role: "user", content: results });
  }

  // Claude kept calling tools without answering; don't leave the customer
  // looking at an empty bubble.
  yield { type: "error", message: "unknown" };
}
