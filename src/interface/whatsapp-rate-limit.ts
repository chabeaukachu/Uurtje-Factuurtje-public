import { logger } from "../server/logger";

export interface WhatsAppRateLimitConfig {
  maxPerWindow: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  windowStart: number;
  maxPerWindow: number;
  windowMs: number;
}

type Counter = { windowStart: number; count: number };

const DEFAULT_MAX_PER_WINDOW = 20;
const DEFAULT_WINDOW_SEC = 60;

function parseNumberEnv(name: string, defaultValue: number): number {
  const raw = process.env[name];
  if (!raw) return defaultValue;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

export class WhatsAppRateLimiter {
  private readonly counters = new Map<string, Counter>();
  private readonly maxPerWindow: number;
  private readonly windowMs: number;

  constructor(config?: Partial<WhatsAppRateLimitConfig>) {
    this.maxPerWindow = config?.maxPerWindow ?? DEFAULT_MAX_PER_WINDOW;
    this.windowMs = config?.windowMs ?? DEFAULT_WINDOW_SEC * 1000;
  }

  check(sender: string): RateLimitResult {
    const now = Date.now();
    const existing = this.counters.get(sender);
    const windowStart = existing?.windowStart ?? now;

    let counter: Counter;
    if (!existing || now - existing.windowStart >= this.windowMs) {
      counter = { windowStart: now, count: 0 };
      this.counters.set(sender, counter);
    } else {
      counter = existing;
    }

    if (counter.count >= this.maxPerWindow) {
      logger.warn({
        source: "whatsapp-rate-limit",
        from: sender,
        count: counter.count,
        windowStart: counter.windowStart,
        maxPerWindow: this.maxPerWindow,
        action: "blocked"
      });
      return {
        allowed: false,
        count: counter.count,
        windowStart: counter.windowStart,
        maxPerWindow: this.maxPerWindow,
        windowMs: this.windowMs
      };
    }

    counter.count += 1;
    return {
      allowed: true,
      count: counter.count,
      windowStart: counter.windowStart,
      maxPerWindow: this.maxPerWindow,
      windowMs: this.windowMs
    };
  }
}

export function createWhatsAppRateLimiterFromEnv(): WhatsAppRateLimiter {
  const maxPerWindow = parseNumberEnv("UF_WA_RATE_LIMIT_MAX_PER_WINDOW", DEFAULT_MAX_PER_WINDOW);
  const windowMs = parseNumberEnv("UF_WA_RATE_LIMIT_WINDOW_SEC", DEFAULT_WINDOW_SEC) * 1000;
  return new WhatsAppRateLimiter({ maxPerWindow, windowMs });
}
