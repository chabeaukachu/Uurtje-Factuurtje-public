import type { LLMClient } from "./client";
import {
  DEFAULT_LLM_BACKOFF_MS,
  DEFAULT_LLM_MAX_RETRIES,
  DEFAULT_LLM_TIMEOUT_MS,
  DEFAULT_OPENAI_MODEL,
  type OpenAIKeySource,
  OpenAIClient
} from "./openai-client";

export type LLMProvider = "console" | "openai";

export class ConsoleLLMClient implements LLMClient {
  async call(): Promise<string> {
    throw new Error("LLM not configured. Set OPENAI_API_KEY and UF_LLM_PROVIDER=openai to enable the OpenAI client.");
  }
}

export interface LLMFactoryResult {
  client: LLMClient;
  modelHint?: string;
  provider: LLMProvider;
  keySource?: OpenAIKeySource;
}

function parseNumberEnv(name: string, defaultValue: number): number {
  const raw = process.env[name];
  if (!raw) return defaultValue;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

function parseNumberEnvClamped(name: string, defaultValue: number, min: number, max: number): number {
  const raw = process.env[name];
  if (!raw) return defaultValue;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return defaultValue;
  return Math.min(max, Math.max(min, parsed));
}

export function createLLMClientFromEnv(): LLMFactoryResult {
  const provider = (process.env.UF_LLM_PROVIDER as LLMProvider | undefined) ?? "console";
  const modelHint = process.env.UF_LLM_MODEL;
  const apiKey = process.env.UF_LLM_API_KEY ?? process.env.OPENAI_API_KEY;
  const keySource: OpenAIKeySource | undefined = process.env.UF_LLM_API_KEY ? "UF_LLM_API_KEY" : process.env.OPENAI_API_KEY ? "OPENAI_API_KEY" : undefined;

  if (provider === "openai" && apiKey) {
    const timeoutMs = parseNumberEnvClamped("UF_LLM_TIMEOUT_MS", DEFAULT_LLM_TIMEOUT_MS, 5000, 300000);
    const maxRetries = parseNumberEnv("UF_LLM_MAX_RETRIES", DEFAULT_LLM_MAX_RETRIES);
    const backoffMs = parseNumberEnv("UF_LLM_BACKOFF_MS", DEFAULT_LLM_BACKOFF_MS);

    const defaultModel = modelHint ?? DEFAULT_OPENAI_MODEL;
    return {
      client: new OpenAIClient({ apiKey, defaultModel, timeoutMs, maxRetries, backoffMs, keySource }),
      modelHint: defaultModel,
      provider: "openai",
      keySource
    };
  }

  return {
    client: new ConsoleLLMClient(),
    modelHint,
    provider: "console",
    keySource
  };
}
