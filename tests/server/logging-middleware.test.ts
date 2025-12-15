import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import { createRequest, createResponse } from "node-mocks-http";
import { EventEmitter } from "events";
import { requestLogger, errorHandler } from "../../src/server/middleware/logging";

describe("logging middleware", () => {
  const originalLog = console.log;
  const originalError = console.error;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    console.log = originalLog;
    console.error = originalError;
  });

  it("adds requestId and logs request summary", async () => {
    const app = express();
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    app.use(express.json());
    app.use(requestLogger);
    app.get("/ping", (_req, res) => res.json({ ok: true }));
    app.use(errorHandler);

    const req = createRequest({ method: "GET", url: "/ping" });
    const res = createResponse({ eventEmitter: EventEmitter });

    await new Promise<void>((resolve, reject) => {
      res.on("end", () => resolve());
      res.on("error", reject);
      app.handle(req, res);
    });

    expect(res.statusCode).toBe(200);
    expect(logSpy).toHaveBeenCalled();
  });

  it("returns 500 with requestId on unhandled error", async () => {
    const app = express();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    app.use(express.json());
    app.use(requestLogger);
    app.get("/boom", () => {
      throw new Error("boom");
    });
    app.use(errorHandler);

    const req = createRequest({ method: "GET", url: "/boom" });
    const res = createResponse({ eventEmitter: EventEmitter });

    await new Promise<void>((resolve, reject) => {
      res.on("end", () => resolve());
      res.on("error", reject);
      app.handle(req, res);
    });

    expect(res.statusCode).toBe(500);
    const body = res._getJSONData();
    expect(body.error).toBe("internal_error");
    expect(typeof body.requestId).toBe("string");
    expect(body.requestId.length).toBeGreaterThan(0);
    expect(errorSpy).toHaveBeenCalled();
  });
});
