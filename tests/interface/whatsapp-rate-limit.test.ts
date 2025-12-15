import { describe, expect, it, beforeEach, vi } from "vitest";
import { WhatsAppRateLimiter } from "../../src/interface/whatsapp-rate-limit";

describe("WhatsAppRateLimiter", () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  it("allows under the limit and blocks after exceeding", () => {
    const limiter = new WhatsAppRateLimiter({ maxPerWindow: 2, windowMs: 1000 });
    const first = limiter.check("sender1");
    const second = limiter.check("sender1");
    const third = limiter.check("sender1");

    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(true);
    expect(third.allowed).toBe(false);
  });

  it("separates different senders", () => {
    const limiter = new WhatsAppRateLimiter({ maxPerWindow: 1, windowMs: 1000 });
    const a1 = limiter.check("a");
    const b1 = limiter.check("b");
    const a2 = limiter.check("a");

    expect(a1.allowed).toBe(true);
    expect(b1.allowed).toBe(true);
    expect(a2.allowed).toBe(false);
  });

  it("resets after window", () => {
    vi.useFakeTimers();
    const limiter = new WhatsAppRateLimiter({ maxPerWindow: 1, windowMs: 1000 });
    const first = limiter.check("sender1");
    expect(first.allowed).toBe(true);

    vi.advanceTimersByTime(1100);
    const second = limiter.check("sender1");
    expect(second.allowed).toBe(true);
  });
});
