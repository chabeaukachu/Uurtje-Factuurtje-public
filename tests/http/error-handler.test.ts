import { describe, it, expect } from "vitest";
import express from "express";
import { createRequest, createResponse } from "node-mocks-http";
import { EventEmitter } from "events";
import { requestLogger, errorHandler } from "../../src/server/middleware/logging";

describe("HTTP error handler integration", () => {
  it("returns 500 with requestId for thrown errors", async () => {
    const app = express();
    app.use(express.json());
    app.use(requestLogger);
    app.get("/boom", () => {
      throw new Error("boom");
    });
    app.use(errorHandler);

    const req = createRequest({ method: "GET", url: "/boom" });
    const res = createResponse({ eventEmitter: EventEmitter });

    await new Promise<void>((resolve, reject) => {
      res.on("end", resolve);
      res.on("error", reject);
      app.handle(req, res);
    });

    expect(res.statusCode).toBe(500);
    const body = res._getJSONData();
    expect(body.error).toBe("internal_error");
    expect(typeof body.requestId).toBe("string");
    expect(body.requestId.length).toBeGreaterThan(0);
  });
});
