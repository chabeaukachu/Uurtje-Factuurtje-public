type LlmStatus = "ok" | "error";
type FlowState = "pending_quote" | "pending_invoice" | "confirmed" | "cancelled" | "error" | "idle";

export interface MetricsSnapshot {
  llm: {
    callsTotal: number;
    successTotal: number;
    errorTotal: number;
    byModel: Record<string, { success: number; error: number }>;
    latencyMs: { sum: number; count: number };
  };
  whatsapp: {
    webhook: { total: number; handled: number; ignored: number; rateLimited: number };
    flow: { confirmed: number; cancelled: number; error: number };
    sender: { success: number; error: number };
  };
  http: {
    rateLimited: number;
  };
}

function createEmptySnapshot(): MetricsSnapshot {
  return {
    llm: {
      callsTotal: 0,
      successTotal: 0,
      errorTotal: 0,
      byModel: {},
      latencyMs: { sum: 0, count: 0 }
    },
    whatsapp: {
      webhook: { total: 0, handled: 0, ignored: 0, rateLimited: 0 },
      flow: { confirmed: 0, cancelled: 0, error: 0 },
      sender: { success: 0, error: 0 }
    },
    http: {
      rateLimited: 0
    }
  };
}

export class MetricsRegistry {
  private data: MetricsSnapshot = createEmptySnapshot();

  reset(): void {
    this.data = createEmptySnapshot();
  }

  snapshot(): MetricsSnapshot {
    const byModelCopy: MetricsSnapshot["llm"]["byModel"] = {};
    for (const [model, stats] of Object.entries(this.data.llm.byModel)) {
      byModelCopy[model] = { ...stats };
    }
    return {
      llm: {
        callsTotal: this.data.llm.callsTotal,
        successTotal: this.data.llm.successTotal,
        errorTotal: this.data.llm.errorTotal,
        byModel: byModelCopy,
        latencyMs: { ...this.data.llm.latencyMs }
      },
      whatsapp: {
        webhook: { ...this.data.whatsapp.webhook },
        flow: { ...this.data.whatsapp.flow },
        sender: { ...this.data.whatsapp.sender }
      },
      http: { ...this.data.http }
    };
  }

  recordLlmAttempt(args: { model: string; status: LlmStatus; durationMs: number }): void {
    this.data.llm.callsTotal += 1;
    if (args.status === "ok") {
      this.data.llm.successTotal += 1;
    } else {
      this.data.llm.errorTotal += 1;
    }
    if (!this.data.llm.byModel[args.model]) {
      this.data.llm.byModel[args.model] = { success: 0, error: 0 };
    }
    this.data.llm.byModel[args.model][args.status === "ok" ? "success" : "error"] += 1;
    this.data.llm.latencyMs.sum += args.durationMs;
    this.data.llm.latencyMs.count += 1;
  }

  recordWhatsAppWebhook(args: { handled?: boolean; ignored?: boolean; rateLimited?: boolean }): void {
    this.data.whatsapp.webhook.total += 1;
    if (args.handled) this.data.whatsapp.webhook.handled += 1;
    if (args.ignored) this.data.whatsapp.webhook.ignored += 1;
    if (args.rateLimited) this.data.whatsapp.webhook.rateLimited += 1;
  }

  recordWhatsAppFlow(args: { state: FlowState }): void {
    if (args.state === "confirmed") this.data.whatsapp.flow.confirmed += 1;
    if (args.state === "cancelled") this.data.whatsapp.flow.cancelled += 1;
    if (args.state === "error") this.data.whatsapp.flow.error += 1;
  }

  recordWhatsAppSender(args: { success: boolean }): void {
    if (args.success) {
      this.data.whatsapp.sender.success += 1;
    } else {
      this.data.whatsapp.sender.error += 1;
    }
  }

  recordHttpRateLimit(): void {
    this.data.http.rateLimited += 1;
  }
}

export const metrics = new MetricsRegistry();
