/**
 * Which AI provider answers customers, read from environment variables.
 *
 *   AI_PROVIDER   anthropic | openai | gemini | openrouter | groq | deepseek | mistral | xai | ollama | custom
 *   AI_API_KEY    the provider's API key (or the provider's own variable, e.g. OPENAI_API_KEY)
 *   AI_MODEL      the model name; required for every provider except Anthropic
 *   AI_BASE_URL   only for "custom" (any OpenAI-compatible endpoint), or to override a preset
 *
 * If AI_PROVIDER is not set, it's inferred from the key's prefix or from which
 * provider-specific variable is set.
 */

export type ProviderId =
  | "anthropic"
  | "openai"
  | "gemini"
  | "openrouter"
  | "groq"
  | "deepseek"
  | "mistral"
  | "xai"
  | "ollama"
  | "custom";

interface Preset {
  name: string;
  /** OpenAI-compatible chat completions base URL; Anthropic uses its own SDK instead. */
  baseUrl?: string;
  /** The provider's own key variable, checked when AI_API_KEY isn't set. */
  keyEnv: string[];
  /** Local servers like Ollama don't need a key. */
  needsKey: boolean;
}

export const PROVIDERS: Record<ProviderId, Preset> = {
  anthropic: { name: "Anthropic (Claude)", keyEnv: ["ANTHROPIC_API_KEY"], needsKey: true },
  openai: { name: "OpenAI", baseUrl: "https://api.openai.com/v1", keyEnv: ["OPENAI_API_KEY"], needsKey: true },
  gemini: {
    name: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    keyEnv: ["GEMINI_API_KEY", "GOOGLE_API_KEY"],
    needsKey: true,
  },
  openrouter: { name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", keyEnv: ["OPENROUTER_API_KEY"], needsKey: true },
  groq: { name: "Groq", baseUrl: "https://api.groq.com/openai/v1", keyEnv: ["GROQ_API_KEY"], needsKey: true },
  deepseek: { name: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", keyEnv: ["DEEPSEEK_API_KEY"], needsKey: true },
  mistral: { name: "Mistral", baseUrl: "https://api.mistral.ai/v1", keyEnv: ["MISTRAL_API_KEY"], needsKey: true },
  xai: { name: "xAI (Grok)", baseUrl: "https://api.x.ai/v1", keyEnv: ["XAI_API_KEY"], needsKey: true },
  ollama: { name: "Ollama (local)", baseUrl: "http://localhost:11434/v1", keyEnv: ["OLLAMA_API_KEY"], needsKey: false },
  custom: { name: "OpenAI-compatible endpoint", keyEnv: [], needsKey: false },
};

export const DEFAULT_ANTHROPIC_MODEL = "claude-opus-5-5";

export interface AiConfig {
  provider: ProviderId;
  name: string;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  needsKey: boolean;
}

type Env = Record<string, string | undefined>;

const clean = (v: string | undefined) => v?.trim() || undefined;

/** Guess the provider from a key's well-known prefix. */
function providerFromKey(key: string): ProviderId {
  if (key.startsWith("sk-ant-")) return "anthropic";
  if (key.startsWith("sk-or-")) return "openrouter";
  if (key.startsWith("gsk_")) return "groq";
  if (key.startsWith("xai-")) return "xai";
  if (key.startsWith("AIza")) return "gemini";
  return "openai";
}

function detectProvider(env: Env): ProviderId {
  const explicit = clean(env.AI_PROVIDER)?.toLowerCase();
  if (explicit) {
    if (explicit in PROVIDERS) return explicit as ProviderId;
    throw new Error(`Unknown AI_PROVIDER "${explicit}". Use one of: ${Object.keys(PROVIDERS).join(", ")}.`);
  }
  if (clean(env.AI_BASE_URL)) return "custom";
  const generic = clean(env.AI_API_KEY);
  if (generic) return providerFromKey(generic);
  for (const id of Object.keys(PROVIDERS) as ProviderId[]) {
    if (PROVIDERS[id].keyEnv.some((k) => clean(env[k]))) return id;
  }
  if (clean(env.ANTHROPIC_AUTH_TOKEN)) return "anthropic";
  return "anthropic";
}

export function aiConfig(env: Env = process.env): AiConfig {
  const provider = detectProvider(env);
  const preset = PROVIDERS[provider];
  const apiKey =
    clean(env.AI_API_KEY) ??
    preset.keyEnv.map((k) => clean(env[k])).find(Boolean) ??
    (provider === "anthropic" ? clean(env.ANTHROPIC_AUTH_TOKEN) : undefined);
  const model =
    clean(env.AI_MODEL) ?? (provider === "anthropic" ? (clean(env.CLAUDE_MODEL) ?? DEFAULT_ANTHROPIC_MODEL) : undefined);
  return {
    provider,
    name: preset.name,
    apiKey,
    model,
    baseUrl: (clean(env.AI_BASE_URL) ?? preset.baseUrl)?.replace(/\/+$/, ""),
    needsKey: preset.needsKey,
  };
}

/** True when there's enough to call the provider; false means demo mode (unless DEMO_MODE=0). */
export function hasCredentials(cfg: AiConfig): boolean {
  return Boolean(cfg.apiKey) || !cfg.needsKey;
}

/** A plain-English description of what's missing, for the server log; null when the config is usable. */
export function configProblem(cfg: AiConfig): string | null {
  const keyVars = ["AI_API_KEY", ...PROVIDERS[cfg.provider].keyEnv].join(" or ");
  if (cfg.needsKey && !cfg.apiKey) return `No API key for ${cfg.name}. Set ${keyVars} in .env.local.`;
  if (!cfg.model) return `No model set for ${cfg.name}. Set AI_MODEL in .env.local to a model your account can use.`;
  if (cfg.provider !== "anthropic" && !cfg.baseUrl) return "AI_PROVIDER=custom needs AI_BASE_URL (an OpenAI-compatible /v1 URL).";
  return null;
}
