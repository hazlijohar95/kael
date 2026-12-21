import { anthropicModelCapabilities, createAnthropic, type AnthropicLanguageModelOptions } from "@ai-sdk/anthropic";
import { createOpenAI, type OpenAILanguageModelResponsesOptions } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { HarnessModel, ReasoningLevel } from "@kael/agent";

export const MODEL_PROVIDERS = {
  anthropic: { keyVariable: "ANTHROPIC_API_KEY", description: "Claude models through the Anthropic API" },
  openai: { keyVariable: "OPENAI_API_KEY", description: "GPT models through the OpenAI API" },
  ollama: { keyVariable: undefined, description: "Local models through Ollama (OLLAMA_HOST, default http://localhost:11434)" },
} as const;

export type ModelProvider = keyof typeof MODEL_PROVIDERS;

export class ReagentError extends Error {
  override readonly name = "ReagentError";
}

const isProvider = (name: string): name is ModelProvider => Object.hasOwn(MODEL_PROVIDERS, name);

export function parseModelId(value: string): { provider: ModelProvider; model: string } {
  const slash = value.indexOf("/");
  const provider = value.slice(0, slash);
  const model = value.slice(slash + 1);
  if (slash <= 0 || !model) throw new ReagentError(`Model "${value}" must be written provider/model, such as anthropic/claude-opus-5-5.`);
  if (!isProvider(provider)) {
    throw new ReagentError(`Model provider "${provider}" is not supported. Use one of: ${Object.keys(MODEL_PROVIDERS).join(", ")}.`);
  }
  return { provider, model };
}

const BINDS_THINKING_TO_HISTORY = /^claude-(?:(?:fable|mythos)-5-[1-9]|(?:opus|sonnet|haiku)-5-5)/;
const RETRIES_DECLINED_TURNS = /^claude-(?:fable-5(?:-[12])?|opus-5(?:-5)?|sonnet-5-5)$/;
const EDITS_WITH_PATCHES = /^gpt-(?:5\.[4-9]|[6-9])(?!.*(?:chat|codex))/;

const withoutSnapshotDate = (modelId: string) => modelId.replace(/-\d{8}$/, "");

function requireKey(variable: string, provider: string): string {
  const key = process.env[variable]?.trim();
  if (!key) throw new ReagentError(`Model provider "${provider}" needs an API key. Set ${variable} in your environment.`);
  return key;
}

function anthropicModel(modelId: string, reasoning: ReasoningLevel | undefined): HarnessModel {
  const model = createAnthropic({ apiKey: requireKey(MODEL_PROVIDERS.anthropic.keyVariable, "anthropic") })(modelId);
  const id = withoutSnapshotDate(modelId);
  const known = anthropicModelCapabilities(id)?.endpoints.messages.capabilities;
  const adaptive = known ? known.reasoning.adaptive : true;
  const effort = reasoning === "none" ? "low" : reasoning;
  const options = {
    cacheControl: { type: "ephemeral" },
    ...(adaptive
      ? {
          thinking: {
            type: "adaptive",
            display: "summarized",
            ...(BINDS_THINKING_TO_HISTORY.test(id) ? { blockBinding: { prefixMismatchBehavior: "drop_block" } } : {}),
          },
        }
      : {}),
    ...(adaptive && effort ? { effort } : {}),
    ...(RETRIES_DECLINED_TURNS.test(id) ? { fallbacks: "default" } : {}),
  } as const satisfies AnthropicLanguageModelOptions;
  return {
    model,
    family: "claude",
    ...(reasoning && !("effort" in options) ? { reasoning } : {}),
    providerOptions: { anthropic: options },
    instructionOptions: { anthropic: { cacheControl: { type: "ephemeral", ttl: "1h" } } },
    historyOptions: { anthropic: { cacheControl: { type: "ephemeral" } } },
  };
}

function openaiModel(modelId: string, reasoning: ReasoningLevel | undefined, cacheKey: string): HarnessModel {
  const provider = createOpenAI({ apiKey: requireKey(MODEL_PROVIDERS.openai.keyVariable, "openai") });
  const options = { store: false, promptCacheKey: cacheKey } satisfies OpenAILanguageModelResponsesOptions;
  return {
    model: provider(modelId),
    family: "gpt",
    ...(reasoning ? { reasoning } : {}),
    providerOptions: { openai: options },
    ...(EDITS_WITH_PATCHES.test(modelId)
      ? { patchTool: (apply) => provider.tools.applyPatch({ execute: ({ operation }) => apply(operation) }) }
      : {}),
  };
}

export function ollamaBaseUrl() {
  const host = process.env.OLLAMA_HOST?.trim() || "http://localhost:11434";
  const withScheme = /^https?:\/\//.test(host) ? host : `http://${host}`;
  return withScheme.replace(/\/+$/, "");
}

function ollamaModel(modelId: string): HarnessModel {
  const provider = createOpenAICompatible({ name: "ollama", baseURL: `${ollamaBaseUrl()}/v1` });
  return { model: provider.chatModel(modelId) };
}

export function resolveModel(options: {
  readonly id: string;
  readonly reasoning?: ReasoningLevel | undefined;
  readonly contextTokens?: number | undefined;
  readonly cacheKey: string;
}): HarnessModel {
  const { provider, model } = parseModelId(options.id);
  const resolved = provider === "anthropic"
    ? anthropicModel(model, options.reasoning)
    : provider === "openai"
      ? openaiModel(model, options.reasoning, options.cacheKey)
      : ollamaModel(model);
  return options.contextTokens ? { ...resolved, inputLimit: options.contextTokens } : resolved;
}

export async function ollamaStatus(): Promise<{ ready: boolean; detail: string }> {
  const url = ollamaBaseUrl();
  try {
    const response = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(2_000) });
    if (!response.ok) return { ready: false, detail: `${url} answered ${response.status}` };
    const body: unknown = await response.json();
    const models = typeof body === "object" && body !== null && "models" in body && Array.isArray(body.models) ? body.models.length : 0;
    return { ready: true, detail: `${url} is up with ${models} models pulled` };
  } catch {
    return { ready: false, detail: `nothing answers at ${url}; start Ollama or set OLLAMA_HOST` };
  }
}

export function modelKeyStatus(provider: ModelProvider): { ready: boolean; detail: string } {
  const variable = MODEL_PROVIDERS[provider].keyVariable;
  if (!variable) return { ready: true, detail: `no key needed; uses ${ollamaBaseUrl()}` };
  return process.env[variable]?.trim()
    ? { ready: true, detail: `${variable} is set` }
    : { ready: false, detail: `${variable} is not set` };
}
