import { describe, it, expect } from "vitest";
import { parseIntent, determineNextStep } from "../../src/interface/whatsapp";

describe("whatsapp intent parsing", () => {
  it("recognizes settings command", () => {
    expect(parseIntent("instellingen")).toBe("settings");
  });

  it("recognizes quote intent", () => {
    expect(parseIntent("nieuwe offerte voor klant X")).toBe("quote");
  });

  it("recognizes invoice intent", () => {
    expect(parseIntent("maak factuur voor klus Y")).toBe("invoice");
  });

  it("falls back to unknown", () => {
    expect(parseIntent("hallo daar")).toBe("unknown");
  });
});

describe("determineNextStep", () => {
  it("returns intent and reply text", () => {
    const result = determineNextStep({ from: "123", text: "offerte" });
    expect(result.intent).toBe("quote");
    expect(result.reply.to).toBe("123");
    expect(result.reply.text.toLowerCase()).toContain("preview");
  });

  it("includes preview/confirmation mention for invoice intent", () => {
    const result = determineNextStep({ from: "123", text: "factuur klus y" });
    expect(result.intent).toBe("invoice");
    expect(result.reply.text.toLowerCase()).toContain("preview");
    expect(result.reply.text.toLowerCase()).toContain("bevestiging");
  });
});
