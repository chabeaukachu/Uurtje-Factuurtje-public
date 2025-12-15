import { describe, it, expect, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createStoreFromEnv } from "../../src/storage";

describe("createStoreFromEnv", () => {
  const originalEnv = { ...process.env };
  let cwdSpy: ReturnType<typeof vi.spyOn> | undefined;

  afterEach(() => {
    process.env = { ...originalEnv };
    cwdSpy?.mockRestore();
  });

  it("defaults to SQLite in ./data/factuur.db when UF_DB_PATH is not set", () => {
    delete process.env.UF_DB_PATH;
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "store-factory-default-"));
    cwdSpy = vi.spyOn(process, "cwd").mockReturnValue(tempDir);

    const store = createStoreFromEnv();
    const dbPath = process.env.UF_DB_PATH;
    expect(dbPath).toBeDefined();
    expect(dbPath?.includes(path.join(tempDir, "data", "factuur.db"))).toBe(true);
    expect(fs.existsSync(dbPath as string)).toBe(true);
    store.setCompanySettings({ name: "Test", address: { street: "x", postalCode: "y", city: "z" }, kvkNumber: "1", vatId: "NL1", iban: "NL00" });
    store.close?.();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("respects UF_DB_PATH when set", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "store-factory-custom-"));
    const customDb = path.join(tempDir, "custom.db");
    process.env.UF_DB_PATH = customDb;
    cwdSpy = vi.spyOn(process, "cwd").mockReturnValue(tempDir);

    const store = createStoreFromEnv();
    store.setCompanySettings({ name: "Custom", address: { street: "a", postalCode: "b", city: "c" }, kvkNumber: "2", vatId: "NL2", iban: "NL00" });
    expect(fs.existsSync(customDb)).toBe(true);
    store.close?.();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });
});
