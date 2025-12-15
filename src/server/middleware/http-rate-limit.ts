import type { Request, Response, NextFunction } from "express";
import { logger } from "../logger";
import { metrics } from "../metrics";

type Counter = { windowStart: number; count: number };

const DEFAULT_MAX_PER_WINDOW = 60;
const DEFAULT_WINDOW_SEC = 60;

function parseNumberEnv(name: string, defaultValue: number): number {
  const raw = process.env[name];
  if (!raw) return defaultValue;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

export class HttpRateLimiter {
  private readonly counters = new Map<string, Counter>();
  constructor(public readonly maxPerWindow: number, public readonly windowMs: number) {}

  check(key: string): { allowed: boolean; counter: Counter } {
    const now = Date.now();
    const existing = this.counters.get(key);
    let counter: Counter;

    if (!existing || now - existing.windowStart >= this.windowMs) {
      counter = { windowStart: now, count: 0 };
      this.counters.set(key, counter);
    } else {
      counter = existing;
    }

    if (counter.count >= this.maxPerWindow) {
      return { allowed: false, counter };
    }

    counter.count += 1;
    return { allowed: true, counter };
  }
}

export function createHttpRateLimiterFromEnv(): HttpRateLimiter {
  const maxPerWindow = parseNumberEnv("UF_HTTP_RATE_LIMIT_MAX_PER_WINDOW", DEFAULT_MAX_PER_WINDOW);
  const windowMs = parseNumberEnv("UF_HTTP_RATE_LIMIT_WINDOW_SEC", DEFAULT_WINDOW_SEC) * 1000;
  return new HttpRateLimiter(maxPerWindow, windowMs);
}

export function createHttpRateLimitMiddleware(limiter: HttpRateLimiter, expectedApiKey?: string | null) {
  return (req: Request, res: Response, next: NextFunction) => {
    const headerKey = req.header("x-api-key");
    const key =
      expectedApiKey && headerKey === expectedApiKey
        ? expectedApiKey
        : req.headers["x-forwarded-for"]?.toString().split(",")[0]?.trim() ||
          req.ip ||
          req.socket.remoteAddress ||
          "unknown";

    const result = limiter.check(key);
    if (!result.allowed) {
      logger.warn({
        source: "http-rate-limit",
        key,
        count: result.counter.count,
        windowStart: result.counter.windowStart,
        maxPerWindow: limiter.maxPerWindow,
        action: "blocked"
      });
      metrics.recordHttpRateLimit();
      return res.status(429).json({ error: "rate_limited" });
    }
    return next();
  };
}
