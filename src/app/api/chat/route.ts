import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { runChat, type ChatEvent } from "@/lib/agent";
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

const hasEnvCredentials = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

const isBillingError = (err: unknown) =>
  err instanceof Anthropic.BadRequestError && /credit balance/i.test(err.message);

function errorCode(err: unknown, streamedAnything: boolean): string {
  if (err instanceof Anthropic.RateLimitError) return "busy";
  if (isBillingError(err)) return "config";
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) return "config";
  if (err instanceof Anthropic.APIError && (err.status ?? 0) >= 500) return "busy";
  // A client-side SDK error before any output means the client couldn't even
  // build the request, which in practice is missing credentials.
  if (err instanceof Anthropic.AnthropicError && !(err instanceof Anthropic.APIError) && !streamedAnything) {
    return "config";
  }
  return "unknown";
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
        const replies = isDemoMode() ? runDemo(messages, { language }) : runChat(messages, { sessionId, language });
        for await (const event of replies) {
          if (req.signal.aborted) break;
          streamedAnything = true;
          send(event);
        }
        send({ type: "done" });
      } catch (err) {
        const code = errorCode(err, streamedAnything);
        if (code === "config") {
          console.error(
            isBillingError(err)
              ? "chat error: the Anthropic account has no credits. Add credits at platform.claude.com → Billing."
              : hasEnvCredentials()
              ? "chat error: Anthropic rejected the API key. Check ANTHROPIC_API_KEY in .env.local."
              : "chat error: no Anthropic API key. Add ANTHROPIC_API_KEY to .env.local and restart the server.",
          );
        } else {
          console.error("chat error", err);
        }
        send({ type: "error", message: code });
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
