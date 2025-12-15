import { describe, it, expect, beforeEach } from "vitest";
import { createRequest, createResponse } from "node-mocks-http";
import { EventEmitter } from "events";
import { createApp } from "../../src/http/app";
import { createLLMClientFromEnv } from "../../src/llm/factory";

const originalEnv = { ...process.env };

function httpRequest(
  app: ReturnType<typeof createApp>,
  method: string,
  url: string,
  body?: any,
  headers?: Record<string, string>
): Promise<{ status: number; json?: any; text?: string }> {
  return new Promise((resolve, reject) => {
    const req = createRequest({
      method,
      url,
      body,
      headers: { "content-type": "application/json", ...(headers ?? {}) }
    });
    const res = createResponse({ eventEmitter: EventEmitter });
    res.on("end", () => {
      try {
        const contentType = res.getHeader("content-type");
        if (typeof contentType === "string" && contentType.includes("application/json")) {
          resolve({ status: res.statusCode, json: res._getJSONData() });
        } else {
          resolve({ status: res.statusCode, text: res._getData() });
        }
      } catch (err) {
        reject(err);
      }
    });
    res.on("error", reject);
    app.handle(req, res);
  });
}

describe("WhatsApp webhook", () => {
  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  it("verifies webhook with correct token", async () => {
    process.env.WHATSAPP_VERIFY_TOKEN = "secret";
    const app = createApp({ llmClient: createLLMClientFromEnv().client });

    const res = await httpRequest(
      app,
      "GET",
      "/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=secret&hub.challenge=12345"
    );

    expect(res.status).toBe(200);
    expect(res.text).toBe("12345");
  });

  it("rejects webhook verification with wrong token", async () => {
    process.env.WHATSAPP_VERIFY_TOKEN = "secret";
    const app = createApp({ llmClient: createLLMClientFromEnv().client });

    const res = await httpRequest(
      app,
      "GET",
      "/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=12345"
    );

    expect(res.status).toBe(403);
  });

  it("handles valid text message payload", async () => {
    const app = createApp({ llmClient: createLLMClientFromEnv().client });
    const payload = {
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  {
                    from: "31612345678",
                    id: "wamid.valid1",
                    type: "text",
                    text: { body: "factuur klus y" }
                  }
                ]
              }
            }
          ]
        }
      ]
    };

    const res = await httpRequest(app, "POST", "/webhook/whatsapp", payload);
    expect(res.status).toBe(200);
    expect(res.json?.ok).toBe(true);
    expect(res.json?.intent).toBeDefined();
  });

  it("ignores duplicate message ids", async () => {
    const app = createApp({ llmClient: createLLMClientFromEnv().client });
    const payload = {
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  {
                    from: "31612345678",
                    id: "wamid.dup1",
                    type: "text",
                    text: { body: "factuur klus y" }
                  }
                ]
              }
            }
          ]
        }
      ]
    };

    const first = await httpRequest(app, "POST", "/webhook/whatsapp", payload);
    expect(first.status).toBe(200);
    const second = await httpRequest(app, "POST", "/webhook/whatsapp", payload);
    expect(second.status).toBe(200);
    expect(second.json?.duplicate).toBe(true);
  });

  it("rate limits when exceeding window", async () => {
    process.env.UF_WA_RATE_LIMIT_MAX_PER_WINDOW = "1";
    process.env.UF_WA_RATE_LIMIT_WINDOW_SEC = "60";
    const app = createApp({ llmClient: createLLMClientFromEnv().client });
    const payload = {
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  {
                    from: "31699999999",
                    type: "text",
                    text: { body: "factuur klus y" }
                  }
                ]
              }
            }
          ]
        }
      ]
    };

    await httpRequest(app, "POST", "/webhook/whatsapp", payload);
    const res = await httpRequest(app, "POST", "/webhook/whatsapp", payload);
    expect(res.status).toBe(200);
    expect(res.json?.rateLimited).toBe(true);
  });

  it("ignores unsupported payloads", async () => {
    const app = createApp({ llmClient: createLLMClientFromEnv().client });
    const payload = {
      entry: [
        {
          changes: [
            {
              value: {
                // no messages
              }
            }
          ]
        }
      ]
    };

    const res = await httpRequest(app, "POST", "/webhook/whatsapp", payload);
    expect(res.status).toBe(200);
    expect(res.json?.ok).toBe(true);
    expect(res.json?.ignored).toBe(true);
  });
});
