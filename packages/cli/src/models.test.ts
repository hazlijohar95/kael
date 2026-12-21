import { afterEach, describe, expect, it } from "vitest";

import { ollamaBaseUrl, parseModelId, ReagentError, resolveModel } from "./models";

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
});

describe("models", () => {
  it("parses provider/model and keeps slashes in the model name", () => {
    expect(parseModelId("ollama/library/qwen3")).toEqual({ provider: "ollama", model: "library/qwen3" });
    expect(() => parseModelId("claude-opus-5-5")).toThrow(ReagentError);
    expect(() => parseModelId("mistral/large")).toThrow(/not supported/);
  });

  it("asks for the provider's key by name", () => {
    delete process.env.ANTHROPIC_API_KEY;
    expect(() => resolveModel({ id: "anthropic/claude-opus-5-5", cacheKey: "a" })).toThrow(/Set ANTHROPIC_API_KEY/);
  });

  it("gives Claude adaptive thinking and caching, and passes the context limit", () => {
    process.env.ANTHROPIC_API_KEY = "test";
    const model = resolveModel({ id: "anthropic/claude-opus-5-5", reasoning: "high", contextTokens: 50_000, cacheKey: "a" });
    expect(model).toMatchObject({ family: "claude", inputLimit: 50_000 });
    expect(model.providerOptions?.anthropic).toMatchObject({ thinking: { type: "adaptive" }, effort: "high" });
  });

  it("reaches Ollama on OLLAMA_HOST without a key", () => {
    process.env.OLLAMA_HOST = "10.0.0.2:11434";
    expect(ollamaBaseUrl()).toBe("http://10.0.0.2:11434");
    expect(resolveModel({ id: "ollama/qwen3", cacheKey: "a" }).family).toBeUndefined();
  });
});
