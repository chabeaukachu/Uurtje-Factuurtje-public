import { describe, expect, it, beforeEach } from "vitest";
import { metrics } from "../../src/server/metrics";

describe("metrics registry", () => {
  beforeEach(() => {
    metrics.reset();
  });

  it("records LLM attempts and aggregates latency", () => {
    metrics.recordLlmAttempt({ model: "gpt-5-mini", status: "ok", durationMs: 10 });
    metrics.recordLlmAttempt({ model: "gpt-5-mini", status: "error", durationMs: 20 });
    metrics.recordLlmAttempt({ model: "other", status: "ok", durationMs: 5 });

    const snap = metrics.snapshot();
    expect(snap.llm.callsTotal).toBe(3);
    expect(snap.llm.successTotal).toBe(2);
    expect(snap.llm.errorTotal).toBe(1);
    expect(snap.llm.byModel["gpt-5-mini"].success).toBe(1);
    expect(snap.llm.byModel["gpt-5-mini"].error).toBe(1);
    expect(snap.llm.latencyMs.sum).toBe(35);
    expect(snap.llm.latencyMs.count).toBe(3);
  });

  it("records WhatsApp webhook/flow/sender and HTTP rate limits", () => {
    metrics.recordWhatsAppWebhook({ handled: true });
    metrics.recordWhatsAppWebhook({ ignored: true });
    metrics.recordWhatsAppWebhook({ rateLimited: true });
    metrics.recordWhatsAppFlow({ state: "confirmed" });
    metrics.recordWhatsAppFlow({ state: "cancelled" });
    metrics.recordWhatsAppFlow({ state: "error" });
    metrics.recordWhatsAppSender({ success: true });
    metrics.recordWhatsAppSender({ success: false });
    metrics.recordHttpRateLimit();

    const snap = metrics.snapshot();
    expect(snap.whatsapp.webhook.total).toBe(3);
    expect(snap.whatsapp.webhook.handled).toBe(1);
    expect(snap.whatsapp.webhook.ignored).toBe(1);
    expect(snap.whatsapp.webhook.rateLimited).toBe(1);
    expect(snap.whatsapp.flow.confirmed).toBe(1);
    expect(snap.whatsapp.flow.cancelled).toBe(1);
    expect(snap.whatsapp.flow.error).toBe(1);
    expect(snap.whatsapp.sender.success).toBe(1);
    expect(snap.whatsapp.sender.error).toBe(1);
    expect(snap.http.rateLimited).toBe(1);
  });
});
