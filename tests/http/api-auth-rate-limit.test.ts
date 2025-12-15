import { describe, it, expect, beforeEach } from "vitest";
import { createRequest, createResponse } from "node-mocks-http";
import { EventEmitter } from "events";
import { createApp } from "../../src/http/app";
import type { LLMClient } from "../../src/llm/client";

class FakeLLM implements LLMClient {
  async call(): Promise<string> {
    return JSON.stringify({
      documentType: "quote",
      rawInput: "offerte",
      missingFields: [],
      customerName: "Klant BV",
      items: [{ description: "Werk", quantity: 1, unitPriceExcl: 50, vatRate: 21 }]
    });
  }
}

const originalEnv = { ...process.env };

function httpRequest(
  app: ReturnType<typeof createApp>,
  method: string,
  url: string,
  body?: any,
  headers?: Record<string, string>,
  remoteAddress?: string
): Promise<{ status: number; json?: any }> {
  return new Promise((resolve, reject) => {
    const req = createRequest({
      method,
      url,
      body,
      headers: { "content-type": "application/json", ...(headers ?? {}) }
    });
    if (remoteAddress) {
      // @ts-expect-error adding connection mock for ip
      req.connection = { remoteAddress };
      // @ts-expect-error socket alias
      req.socket = { remoteAddress };
    }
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

describe("HTTP API key auth and rate limiting", () => {
  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  it("returns 401 when API key is set and missing", async () => {
    process.env.UF_API_KEY = "secret";
    const app = createApp({ llmClient: new FakeLLM() });

    const res = await httpRequest(app, "POST", "/api/quote/draft", { text: "offerte klus" });
    expect(res.status).toBe(401);
    expect(res.json.error).toBe("unauthorized");
  });

  it("returns 401 when API key is invalid", async () => {
    process.env.UF_API_KEY = "secret";
    const app = createApp({ llmClient: new FakeLLM() });

    const res = await httpRequest(
      app,
      "POST",
      "/api/quote/draft",
      { text: "offerte klus" },
      { "x-api-key": "wrong" }
    );
    expect(res.status).toBe(401);
  });

  it("allows when API key is correct", async () => {
    process.env.UF_API_KEY = "secret";
    const app = createApp({ llmClient: new FakeLLM() });

    const res = await httpRequest(
      app,
      "POST",
      "/api/quote/draft",
      { text: "offerte klus" },
      { "x-api-key": "secret" }
    );
    expect(res.status).toBe(200);
    expect(res.json.ok).toBe(true);
  });

  it("rate limits repeated calls", async () => {
    process.env.UF_HTTP_RATE_LIMIT_MAX_PER_WINDOW = "1";
    process.env.UF_HTTP_RATE_LIMIT_WINDOW_SEC = "60";
    const app = createApp({ llmClient: new FakeLLM() });

    const first = await httpRequest(app, "POST", "/api/quote/draft", { text: "offerte klus" });
    expect(first.status).toBe(200);

    const second = await httpRequest(app, "POST", "/api/quote/draft", { text: "offerte klus" });
    expect(second.status).toBe(429);
    expect(second.json.error).toBe("rate_limited");
  });

  it("separates limits by client key (IP)", async () => {
    process.env.UF_HTTP_RATE_LIMIT_MAX_PER_WINDOW = "1";
    process.env.UF_HTTP_RATE_LIMIT_WINDOW_SEC = "60";
    const app = createApp({ llmClient: new FakeLLM() });

    const ip1first = await httpRequest(
      app,
      "POST",
      "/api/quote/draft",
      { text: "offerte klus" },
      { "x-forwarded-for": "1.1.1.1" }
    );
    expect(ip1first.status).toBe(200);

    const ip1second = await httpRequest(
      app,
      "POST",
      "/api/quote/draft",
      { text: "offerte klus" },
      { "x-forwarded-for": "1.1.1.1" }
    );
    expect(ip1second.status).toBe(429);

    const ip2first = await httpRequest(
      app,
      "POST",
      "/api/quote/draft",
      { text: "offerte klus" },
      { "x-forwarded-for": "2.2.2.2" }
    );
    expect(ip2first.status).toBe(200);
  });
});
