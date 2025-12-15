import { describe, it, expect } from "vitest";

describe("sanity", () => {
  it("adds numbers deterministically", () => {
    expect(1 + 1).toBe(2);
  });
});
