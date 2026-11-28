/**
 * Chat through any provider that speaks the OpenAI Chat Completions format
 * (OpenAI, Gemini, OpenRouter, Groq, DeepSeek, Mistral, xAI, Ollama, ...).
 * Same tools, prompt and events as the Claude path in ../agent.ts.
 */
import type { ChatEvent, ChatTurn } from "../agent";
import { SYSTEM_PROMPT } from "../prompt";
import { runTool, toolDefinitions, type ToolContext } from "../tools";
import type { AiConfig } from "./config";

const MAX_TOOL_ROUNDS = 6;

/** An HTTP error from the provider, kept structured so the route can tell the customer the right thing. */
export class ProviderError extends Error {
  constructor(
    readonly provider: string,
    readonly status: number,
    readonly code: string | undefined,
    message: string,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
type Message =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

const tools = toolDefinitions.map((t) => ({
  type: "function" as const,
  function: { name: t.name, description: t.description, parameters: t.input_schema },
}));

type Fetch = typeof fetch;

async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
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
      if (line.startsWith("data:")) yield line.slice(5).trim();
    }
  }
  if (buffer.trim().startsWith("data:")) yield buffer.trim().slice(5).trim();
}

async function providerError(cfg: AiConfig, res: Response): Promise<ProviderError> {
  const text = await res.text().catch(() => "");
  let code: string | undefined;
  let message = text.slice(0, 500) || res.statusText;
  try {
    const body = JSON.parse(text);
    const err = Array.isArray(body) ? body[0]?.error : body.error;
    code = err?.code ?? err?.type ?? err?.status;
    message = err?.message ?? message;
  } catch {
    /* not JSON */
  }
  return new ProviderError(cfg.name, res.status, code ? String(code) : undefined, message);
}

export async function* runChatCompatible(
  history: ChatTurn[],
  ctx: ToolContext,
  cfg: AiConfig,
  fetchImpl: Fetch = fetch,
): AsyncGenerator<ChatEvent> {
  const messages: Message[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history.map((t) => ({ role: t.role, content: t.content })),
  ];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const res = await fetchImpl(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
      },
      body: JSON.stringify({ model: cfg.model, messages, tools, stream: true }),
    });
    if (!res.ok || !res.body) throw await providerError(cfg, res);

    let text = "";
    let finish: string | null = null;
    const calls: ToolCall[] = [];

    for await (const data of sseData(res.body)) {
      if (data === "[DONE]") break;
      const chunk = JSON.parse(data);
      if (chunk.error) throw new ProviderError(cfg.name, 500, chunk.error.code, chunk.error.message ?? "stream error");
      const choice = chunk.choices?.[0];
      if (!choice) continue;
      const delta = choice.delta ?? {};
      if (typeof delta.content === "string" && delta.content) {
        text += delta.content;
        yield { type: "text", text: delta.content };
      }
      for (const [position, tc] of (delta.tool_calls ?? []).entries()) {
        const i = typeof tc.index === "number" ? tc.index : position;
        if (!calls[i]) {
          calls[i] = { id: tc.id ?? `call_${round}_${i}`, type: "function", function: { name: "", arguments: "" } };
        }
        if (tc.id) calls[i].id = tc.id;
        if (tc.function?.name) {
          if (!calls[i].function.name) yield { type: "status", tool: tc.function.name };
          calls[i].function.name = tc.function.name;
        }
        if (tc.function?.arguments) calls[i].function.arguments += tc.function.arguments;
      }
      if (choice.finish_reason) finish = choice.finish_reason;
    }

    const toolCalls = calls.filter(Boolean);
    if (finish === "content_filter") {
      yield { type: "error", message: "refusal" };
      return;
    }
    if (toolCalls.length === 0) return;

    messages.push({ role: "assistant", content: text || null, tool_calls: toolCalls });
    for (const call of toolCalls) {
      let input: unknown;
      try {
        input = call.function.arguments ? JSON.parse(call.function.arguments) : {};
      } catch {
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify({ error: "Tool arguments were not valid JSON. Call the tool again." }),
        });
        continue;
      }
      const outcome = await runTool(call.function.name, input, ctx);
      if (outcome.ui) yield outcome.ui;
      messages.push({ role: "tool", tool_call_id: call.id, content: outcome.content });
    }
  }

  // The model kept calling tools without answering; don't leave an empty bubble.
  yield { type: "error", message: "unknown" };
}
