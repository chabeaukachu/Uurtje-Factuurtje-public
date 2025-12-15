import { describe, it, expect, beforeEach } from "vitest";
import { createRequest, createResponse } from "node-mocks-http";
import { EventEmitter } from "events";
import { createApp } from "../../src/http/app";
import type { LLMClient } from "../../src/llm/client";

class FakeLLMOk implements LLMClient {
  async call(): Promise<string> {
    return "OK";
  }
}

class FakeLLMTimeout implements LLMClient {
  async call(): Promise<string> {
    const err = new Error("timed out");
    (err as { status?: string }).status = "timeout";
    throw err;
  }
}

class FakeLLMError implements LLMClient {
  async call(): Promise<string> {
    throw new Error("boom");
  }
}

function httpRequest(app: ReturnType<typeof createApp>, method: string, url: string) {
  return new Promise<{ status: number; body: any }>((resolve, reject) => {
    const req = createRequest({ method, url });
    const res = createResponse({ eventEmitter: EventEmitter });
    res.on("end", () => {
      try {
        const data = res._getData();
        resolve({ status: res.statusCode, body: JSON.parse(data || "{}") });
      } catch (err) {
        reject(err);
      }
    });
    res.on("error", reject);
    app.handle(req, res);
  });
}

const originalEnv = { ...process.env };

describe("/health/llm", () => {
  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  it("returns ok when LLM responds", async () => {
    const app = createApp({ llmClient: new FakeLLMOk(), llmProvider: "openai" });
    const res = await httpRequest(app, "GET", "/health/llm");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it("returns timeout reason when LLM times out", async () => {
    const app = createApp({ llmClient: new FakeLLMTimeout(), llmProvider: "openai" });
    const res = await httpRequest(app, "GET", "/health/llm");
    expect(res.status).toBe(503);
    expect(res.body.ok).toBe(false);
    expect(res.body.reason).toBe("timeout");
  });

  it("returns not_configured when provider is console", async () => {
    const app = createApp({ llmClient: new FakeLLMError(), llmProvider: "console" });
    const res = await httpRequest(app, "GET", "/health/llm");
    expect(res.status).toBe(503);
    expect(res.body.reason).toBe("not_configured");
  });
});
