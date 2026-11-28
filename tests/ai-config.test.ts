import { describe, expect, it } from "vitest";
import { aiConfig, configProblem, hasCredentials } from "@/lib/ai/config";

describe("aiConfig", () => {
  it("defaults to Anthropic with the Claude model", () => {
    const cfg = aiConfig({ ANTHROPIC_API_KEY: "sk-ant-x" });
    expect(cfg).toMatchObject({ provider: "anthropic", apiKey: "sk-ant-x", model: "claude-opus-5-5" });
    expect(configProblem(cfg)).toBeNull();
  });

  it("infers the provider from the key prefix in AI_API_KEY", () => {
    expect(aiConfig({ AI_API_KEY: "sk-ant-abc" }).provider).toBe("anthropic");
    expect(aiConfig({ AI_API_KEY: "sk-or-v1-abc" }).provider).toBe("openrouter");
    expect(aiConfig({ AI_API_KEY: "gsk_abc" }).provider).toBe("groq");
    expect(aiConfig({ AI_API_KEY: "AIzaSyabc" }).provider).toBe("gemini");
    expect(aiConfig({ AI_API_KEY: "xai-abc" }).provider).toBe("xai");
    expect(aiConfig({ AI_API_KEY: "sk-proj-abc" }).provider).toBe("openai");
  });

  it("uses the provider's own key variable and preset URL", () => {
    const cfg = aiConfig({ OPENAI_API_KEY: "sk-proj-1", AI_MODEL: "my-model" });
    expect(cfg).toMatchObject({ provider: "openai", apiKey: "sk-proj-1", baseUrl: "https://api.openai.com/v1" });
    expect(aiConfig({ GEMINI_API_KEY: "AIza1", AI_MODEL: "m" }).baseUrl).toBe(
      "https://generativelanguage.googleapis.com/v1beta/openai",
    );
  });

  it("honours an explicit AI_PROVIDER over the key prefix", () => {
    expect(aiConfig({ AI_PROVIDER: "DeepSeek", AI_API_KEY: "sk-123", AI_MODEL: "m" }).provider).toBe("deepseek");
  });

  it("requires a model for providers other than Anthropic", () => {
    const cfg = aiConfig({ AI_PROVIDER: "openai", AI_API_KEY: "sk-1" });
    expect(configProblem(cfg)).toMatch(/AI_MODEL/);
  });

  it("supports any OpenAI-compatible endpoint and local Ollama without a key", () => {
    const custom = aiConfig({ AI_BASE_URL: "https://llm.example.com/v1/", AI_MODEL: "m" });
    expect(custom).toMatchObject({ provider: "custom", baseUrl: "https://llm.example.com/v1" });
    expect(hasCredentials(custom)).toBe(true);
    const ollama = aiConfig({ AI_PROVIDER: "ollama", AI_MODEL: "qwen" });
    expect(hasCredentials(ollama)).toBe(true);
    expect(configProblem(ollama)).toBeNull();
  });

  it("has no credentials, so demo mode, when nothing is set", () => {
    expect(hasCredentials(aiConfig({}))).toBe(false);
  });

  it("rejects an unknown provider name", () => {
    expect(() => aiConfig({ AI_PROVIDER: "skynet" })).toThrow(/Unknown AI_PROVIDER/);
  });
});
