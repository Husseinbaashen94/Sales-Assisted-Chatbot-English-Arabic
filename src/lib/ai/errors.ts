import Anthropic from "@anthropic-ai/sdk";
import { configProblem, type AiConfig } from "./config";
import { ProviderError } from "./openaiCompatible";

/**
 * What the customer is told ("busy", "config", "unknown") and, for setup problems, a line for
 * the server log saying exactly what to fix. Customers never see provider names or details.
 */
export interface Classified {
  code: "busy" | "config" | "unknown";
  hint?: string;
}

const BILLING = /credit balance|insufficient[_ ]quota|quota|billing|payment required|exceeded your current/i;

export function classifyError(err: unknown, cfg: AiConfig, streamedAnything: boolean): Classified {
  const where = `${cfg.name}${cfg.model ? `, model ${cfg.model}` : ""}`;
  const noCredit = { code: "config" as const, hint: `${cfg.name} says the account has no credit or quota left. Add credit in the provider's billing settings.` };
  const badKey = { code: "config" as const, hint: `${cfg.name} rejected the API key. Check AI_API_KEY in .env.local.` };
  const badModel = {
    code: "config" as const,
    hint: `${cfg.name} doesn't recognise the model (${cfg.model}). Set AI_MODEL to a model your account can use.`,
  };

  // Anthropic SDK errors.
  if (err instanceof Anthropic.APIError) {
    if (err instanceof Anthropic.BadRequestError && BILLING.test(err.message)) return noCredit;
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) return badKey;
    if (err instanceof Anthropic.NotFoundError) return badModel;
    if (err instanceof Anthropic.RateLimitError) return { code: "busy" };
    if ((err.status ?? 0) >= 500) return { code: "busy" };
    return { code: "unknown" };
  }
  if (err instanceof Anthropic.AnthropicError && !streamedAnything) {
    // The SDK couldn't build the request, which in practice means missing credentials.
    return { code: "config", hint: configProblem(cfg) ?? `Couldn't call ${where}: ${err.message}` };
  }

  // OpenAI-compatible providers.
  if (err instanceof ProviderError) {
    const text = `${err.code ?? ""} ${err.message}`;
    if (err.status === 402 || BILLING.test(text)) return noCredit;
    if (err.status === 401 || err.status === 403) return badKey;
    if (err.status === 404 || /model/i.test(err.code ?? "") || /model.*(not found|does not exist|invalid)/i.test(err.message)) {
      return badModel;
    }
    if (err.status === 429 || err.status >= 500) return { code: "busy" };
    return { code: "unknown" };
  }

  // fetch() itself failed: wrong AI_BASE_URL, Ollama not running, or the network is down.
  if (err instanceof TypeError && /fetch/i.test(err.message) && !streamedAnything) {
    return { code: "busy", hint: `Couldn't reach ${cfg.name} at ${cfg.baseUrl}. Check AI_BASE_URL and that the server is running.` };
  }
  return { code: "unknown" };
}
