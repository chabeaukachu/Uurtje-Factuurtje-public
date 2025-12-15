import { describe, it, expect, beforeEach } from "vitest";
import { createRequest, createResponse } from "node-mocks-http";
import { EventEmitter } from "events";
import { createApp } from "../../src/http/app";
import { metrics } from "../../src/server/metrics";
import type { LLMClient } from "../../src/llm/client";

class FakeLLM implements LLMClient {
  async call(): Promise<string> {
    return "{}";
  }
}

const originalEnv = { ...process.env };

function httpRequest(app: ReturnType<typeof createApp>, method: string, url: string) {
  return new Promise<{ status: number; json?: any }>((resolve, reject) => {
    const req = createRequest({ method, url });
    const res = createResponse({ eventEmitter: EventEmitter });
    res.on("end", () => {
      try {
        const data = res.getHeader("content-type")?.toString().includes("application/json")
          ? res._getJSONData()
          : res._getData();
        resolve({ status: res.statusCode, json: data });
      } catch (err) {
        reject(err);
      }
    });
    res.on("error", reject);
    app.handle(req, res);
  });
}

describe("metrics-lite endpoint", () => {
  beforeEach(() => {
    process.env = { ...originalEnv };
    metrics.reset();
  });

  it("returns 404 when metrics are disabled", async () => {
    delete process.env.UF_METRICS_LITE_ENABLED;
    const app = createApp({ llmClient: new FakeLLM() });
    const res = await httpRequest(app, "GET", "/metrics-lite");
    expect(res.status).toBe(404);
  });

  it("returns metrics snapshot when enabled", async () => {
    process.env.UF_METRICS_LITE_ENABLED = "true";
    const app = createApp({ llmClient: new FakeLLM() });

    metrics.recordLlmAttempt({ model: "gpt-5-mini", status: "ok", durationMs: 5 });
    metrics.recordWhatsAppWebhook({ handled: true });
    metrics.recordHttpRateLimit();

    const res = await httpRequest(app, "GET", "/metrics-lite");
    expect(res.status).toBe(200);
    expect(res.json.llm.callsTotal).toBe(1);
    expect(res.json.whatsapp.webhook.handled).toBe(1);
    expect(res.json.http.rateLimited).toBe(1);
  });
});
