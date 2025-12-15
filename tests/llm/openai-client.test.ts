import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_OPENAI_MODEL,
  DEFAULT_LLM_BACKOFF_MS,
  DEFAULT_LLM_MAX_RETRIES,
  DEFAULT_LLM_TIMEOUT_MS,
  OpenAIClient
} from "../../src/llm/openai-client";

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };

beforeEach(() => {
  process.env = { ...originalEnv };
});

afterEach(() => {
  vi.restoreAllMocks();
  process.env = originalEnv;
  if (originalFetch) {
    globalThis.fetch = originalFetch;
  } else {
    // @ts-expect-error delete fetch if it was not originally defined
    delete globalThis.fetch;
  }
});

describe("OpenAIClient", () => {
  it("returns assistant content on success", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: '{ "hello": "world" }' } }]
      })
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new OpenAIClient({ apiKey: "test-key", defaultModel: "test-model" });
    const result = await client.call({ system: "sys", user: "user" });

    expect(result).toBe('{ "hello": "world" }');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse((mockFetch.mock.calls[0]?.[1]?.body as string) ?? "{}");
    expect(body.model).toBe("test-model");
    expect(body.messages).toHaveLength(2);
  });

  it("supports array-based content responses", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            message: {
              content: [
                { type: "text", text: "{ \"foo\": \"bar\" }" },
                { type: "text", text: "" }
              ]
            }
          }
        ]
      })
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new OpenAIClient({ apiKey: "test-key" });
    const result = await client.call({ system: "sys", user: "user", modelHint: DEFAULT_OPENAI_MODEL });

    expect(result).toBe('{ "foo": "bar" }');
  });

  it("throws on non-OK responses", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => "boom"
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new OpenAIClient({ apiKey: "test-key" });
    await expect(client.call({ system: "sys", user: "user" })).rejects.toThrow(/500/);
  });

  it("throws when content is missing", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ choices: [] })
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new OpenAIClient({ apiKey: "test-key" });
    await expect(client.call({ system: "sys", user: "user" })).rejects.toThrow(/missing content/i);
  });

  it("times out when fetch hangs and does not exceed timeout", async () => {
    vi.stubGlobal(
      "fetch",
      () =>
        new Promise((_resolve, _reject) => {
          // never resolves
        })
    );

    const client = new OpenAIClient({
      apiKey: "test-key",
      timeoutMs: 10,
      maxRetries: 0,
      backoffMs: 0
    });

    const promise = client.call({ system: "sys", user: "user" });
    await expect(promise).rejects.toThrow(/timed out/i);
  });

  it("retries after a failure and succeeds on second attempt", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: async () => "server error"
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: '{ "ok": true }' } }]
        })
      });
    vi.stubGlobal("fetch", mockFetch);

    const client = new OpenAIClient({
      apiKey: "test-key",
      timeoutMs: 50,
      maxRetries: 1,
      backoffMs: 0
    });

    const result = await client.call({ system: "sys", user: "user" });
    expect(result).toBe('{ "ok": true }');
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("fails after exhausting retries", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => "server error"
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new OpenAIClient({
      apiKey: "test-key",
      timeoutMs: 20,
      maxRetries: 1,
      backoffMs: 0
    });

    await expect(client.call({ system: "sys", user: "user" })).rejects.toThrow(/after 2 attempt/i);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("uses defaults when no options provided", async () => {
    const client = new OpenAIClient({ apiKey: "test-key" });
    expect((client as unknown as { timeoutMs: number }).timeoutMs).toBe(DEFAULT_LLM_TIMEOUT_MS);
    expect((client as unknown as { maxRetries: number }).maxRetries).toBe(DEFAULT_LLM_MAX_RETRIES);
    expect((client as unknown as { backoffMs: number }).backoffMs).toBe(DEFAULT_LLM_BACKOFF_MS);
  });

  it("omits temperature for mini models even when UF_LLM_TEMPERATURE is set", async () => {
    process.env.UF_LLM_TEMPERATURE = "0";
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: '{ "ok": true }' } }]
      })
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new OpenAIClient({ apiKey: "test-key", defaultModel: "gpt-5-mini" });
    await client.call({ system: "sys", user: "user" });

    const body = JSON.parse((mockFetch.mock.calls[0]?.[1]?.body as string) ?? "{}");
    expect(body.temperature).toBeUndefined();
  });

  it("includes temperature for non-mini models when UF_LLM_TEMPERATURE is set", async () => {
    process.env.UF_LLM_TEMPERATURE = "0";
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: '{ "ok": true }' } }]
      })
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new OpenAIClient({ apiKey: "test-key", defaultModel: "gpt-4.1" });
    await client.call({ system: "sys", user: "user" });

    const body = JSON.parse((mockFetch.mock.calls[0]?.[1]?.body as string) ?? "{}");
    expect(body.temperature).toBe(0);
  });
});
