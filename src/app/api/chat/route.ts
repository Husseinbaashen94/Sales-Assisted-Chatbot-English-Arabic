import { z } from "zod";
import { runChat, type ChatEvent, type ChatTurn } from "@/lib/agent";
import { aiConfig, configProblem, type AiConfig } from "@/lib/ai/config";
import { classifyError } from "@/lib/ai/errors";
import { runChatCompatible } from "@/lib/ai/openaiCompatible";
import { isDemoMode, runDemo } from "@/lib/demo";
import { rateLimit } from "@/lib/rateLimit";

const Body = z.object({
  sessionId: z.string().min(8).max(64),
  language: z.enum(["ar", "en"]).default("ar"),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) }))
    .min(1)
    .max(60)
    .refine((m) => m.length > 0 && m[0].role === "user" && m[m.length - 1].role === "user", {
      message: "Conversation must start and end with a user message",
    }),
});

function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}

/** A configuration mistake the site owner has to fix; customers see the "not set up" message. */
class SetupError extends Error {}

/** The model's reply stream for the configured provider, or the rule-based demo. */
function replyStream(messages: ChatTurn[], ctx: { sessionId: string; language: string }): AsyncGenerator<ChatEvent> {
  if (isDemoMode()) return runDemo(messages, ctx);
  let cfg: AiConfig;
  try {
    cfg = aiConfig();
  } catch (err) {
    throw new SetupError((err as Error).message); // e.g. a typo in AI_PROVIDER
  }
  const problem = configProblem(cfg);
  if (problem) throw new SetupError(problem);
  return cfg.provider === "anthropic" ? runChat(messages, ctx) : runChatCompatible(messages, ctx, cfg);
}

export async function POST(req: Request) {
  if (!rateLimit(clientIp(req))) {
    return Response.json({ error: "rate_limited" }, { status: 429 });
  }

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "bad_request", details: parsed.error.issues }, { status: 400 });
  }
  const { sessionId, language, messages } = parsed.data;

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let streamedAnything = false;
      const send = (e: ChatEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      try {
        for await (const event of replyStream(messages, { sessionId, language })) {
          if (req.signal.aborted) break;
          streamedAnything = true;
          send(event);
        }
        send({ type: "done" });
      } catch (err) {
        if (err instanceof SetupError) {
          console.error(`chat error: ${err.message}`);
          send({ type: "error", message: "config" });
        } else {
          const { code, hint } = classifyError(err, aiConfig(), streamedAnything);
          if (hint) console.error(`chat error: ${hint}`);
          else console.error("chat error", err);
          send({ type: "error", message: code });
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
