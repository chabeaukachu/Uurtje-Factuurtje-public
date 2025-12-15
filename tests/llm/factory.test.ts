import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createLLMClientFromEnv, ConsoleLLMClient } from "../../src/llm/factory";
import { DEFAULT_LLM_TIMEOUT_MS, DEFAULT_OPENAI_MODEL, OpenAIClient } from "../../src/llm/openai-client";

const originalEnv = { ...process.env };

beforeEach(() => {
  process.env = { ...originalEnv };
});

afterEach(() => {
  process.env = originalEnv;
});

describe("createLLMClientFromEnv", () => {
  it("defaults to console client when no API key is set", () => {
    delete process.env.OPENAI_API_KEY;
    delete process.env.UF_LLM_PROVIDER;
    const { client, provider } = createLLMClientFromEnv();
    expect(client).toBeInstanceOf(ConsoleLLMClient);
    expect(provider).toBe("console");
  });

  it("uses OpenAI client when provider is openai and key is present", () => {
    process.env.OPENAI_API_KEY = "test-key";
    process.env.UF_LLM_PROVIDER = "openai";
    process.env.UF_LLM_MODEL = "gpt-4.1-mini";

    const { client, modelHint, provider, keySource } = createLLMClientFromEnv();
    expect(client).toBeInstanceOf(OpenAIClient);
    expect(provider).toBe("openai");
    expect(modelHint).toBe("gpt-4.1-mini");
    expect(keySource).toBe("OPENAI_API_KEY");
  });

  it("falls back to console client when provider=openai but key is missing", () => {
    delete process.env.OPENAI_API_KEY;
    process.env.UF_LLM_PROVIDER = "openai";

    const { client, modelHint, provider } = createLLMClientFromEnv();
    expect(client).toBeInstanceOf(ConsoleLLMClient);
    expect(provider).toBe("console");
    expect(modelHint).toBeUndefined();
  });

  it("applies default model when none provided", () => {
    process.env.OPENAI_API_KEY = "test-key";
    process.env.UF_LLM_PROVIDER = "openai";
    delete process.env.UF_LLM_MODEL;

    const { modelHint } = createLLMClientFromEnv();
    expect(modelHint).toBe(DEFAULT_OPENAI_MODEL);
  });

  it("prefers UF_LLM_API_KEY over OPENAI_API_KEY", () => {
    process.env.UF_LLM_PROVIDER = "openai";
    process.env.UF_LLM_API_KEY = "uf-key";
    process.env.OPENAI_API_KEY = "fallback-key";

    const { client, keySource } = createLLMClientFromEnv();
    expect(client).toBeInstanceOf(OpenAIClient);
    expect((client as unknown as { apiKey: string }).apiKey).toBe("uf-key");
    expect(keySource).toBe("UF_LLM_API_KEY");
  });

  it("clamps timeout from env", () => {
    process.env.UF_LLM_PROVIDER = "openai";
    process.env.OPENAI_API_KEY = "test-key";
    process.env.UF_LLM_TIMEOUT_MS = "999999"; // above max

    const { client } = createLLMClientFromEnv();
    expect((client as unknown as { timeoutMs: number }).timeoutMs).toBe(300000);

    process.env.UF_LLM_TIMEOUT_MS = "4000"; // below min
    const { client: client2 } = createLLMClientFromEnv();
    expect((client2 as unknown as { timeoutMs: number }).timeoutMs).toBe(5000);

    delete process.env.UF_LLM_TIMEOUT_MS;
    const { client: client3 } = createLLMClientFromEnv();
    expect((client3 as unknown as { timeoutMs: number }).timeoutMs).toBe(DEFAULT_LLM_TIMEOUT_MS);
  });
});
