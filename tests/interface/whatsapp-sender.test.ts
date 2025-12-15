import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createWhatsAppSender,
  createWhatsAppSenderFromEnv,
  type WhatsAppSenderConfig
} from "../../src/interface/whatsapp-sender";

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };

function mockFetchOnce(response: { ok: boolean; status: number; json?: () => Promise<any>; text?: () => Promise<string> }) {
  return vi.fn().mockResolvedValue({
    ok: response.ok,
    status: response.status,
    json: response.json ?? (async () => ({})),
    text: response.text ?? (async () => "")
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  process.env = { ...originalEnv };
  if (originalFetch) {
    globalThis.fetch = originalFetch;
  } else {
    // @ts-expect-error delete fetch if not defined
    delete globalThis.fetch;
  }
});

describe("whatsapp-sender", () => {
  const baseConfig: WhatsAppSenderConfig = {
    accessToken: "token",
    phoneNumberId: "12345",
    apiVersion: "v20.0"
  };

  it("sends text successfully and returns message id", async () => {
    const mock = mockFetchOnce({
      ok: true,
      status: 200,
      json: async () => ({ messages: [{ id: "wamid.ABC" }] })
    });
    vi.stubGlobal("fetch", mock);

    const sender = createWhatsAppSender(baseConfig);
    const result = await sender.sendText({ to: "31612345678", body: "Hallo" });

    expect(result.success).toBe(true);
    expect(result.messageId).toBe("wamid.ABC");
    expect(mock).toHaveBeenCalledTimes(1);
    const call = mock.mock.calls[0];
    expect(call?.[0]).toContain("/v20.0/12345/messages");
    const options = call?.[1] as RequestInit;
    expect(options?.method).toBe("POST");
    expect((options?.headers as Record<string, string>)?.Authorization).toBe("Bearer token");
    expect((options?.headers as Record<string, string>)?.["Content-Type"]).toBe("application/json");
    const parsedBody = JSON.parse((options?.body as string) ?? "{}");
    expect(parsedBody.to).toBe("31612345678");
    expect(parsedBody.text.body).toBe("Hallo");
  });

  it("returns failure on non-OK response with error info", async () => {
    const mock = mockFetchOnce({
      ok: false,
      status: 400,
      json: async () => ({ error: { message: "bad request", code: "400" } })
    });
    vi.stubGlobal("fetch", mock);

    const sender = createWhatsAppSender(baseConfig);
    const result = await sender.sendText({ to: "31612345678", body: "Hallo" });

    expect(result.success).toBe(false);
    expect(result.errorMessage).toContain("bad request");
    expect(result.errorCode).toBe("400");
    expect(result.httpStatus).toBe(400);
  });

  it("returns failure on timeout", async () => {
    vi.stubGlobal(
      "fetch",
      () =>
        new Promise((_resolve) => {
          // never resolves
        })
    );
    const sender = createWhatsAppSender({ ...baseConfig, timeoutMs: 5 });
    const result = await sender.sendText({ to: "31612345678", body: "Hallo" });
    expect(result.success).toBe(false);
    expect(result.errorMessage).toMatch(/timeout/i);
  });

  it("creates sender from env when vars present", () => {
    process.env.WHATSAPP_CLOUD_ACCESS_TOKEN = "token";
    process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID = "pnid";
    process.env.WHATSAPP_CLOUD_API_VERSION = "v19.0";

    const sender = createWhatsAppSenderFromEnv();
    expect(sender).not.toBeNull();
  });

  it("returns null from env factory when missing vars", () => {
    delete process.env.WHATSAPP_CLOUD_ACCESS_TOKEN;
    delete process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID;
    const sender = createWhatsAppSenderFromEnv();
    expect(sender).toBeNull();
  });
});
