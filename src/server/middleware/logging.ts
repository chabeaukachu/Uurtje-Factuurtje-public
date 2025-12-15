import type { Request, Response, NextFunction } from "express";
import { randomUUID } from "node:crypto";
import { logger } from "../logger";

declare module "express-serve-static-core" {
  interface Request {
    requestId?: string;
  }
}

function getRequestId(req: Request): string {
  const raw = req.headers["x-request-id"];
  const headerId = Array.isArray(raw) ? raw[0] : raw;
  return (headerId as string | undefined) || randomUUID();
}

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const requestId = getRequestId(req);
  req.requestId = requestId;
  res.locals.requestId = requestId;
  const start = Date.now();

  res.on("finish", () => {
    const duration = Date.now() - start;
    logger.info({
      requestId,
      method: req.method,
      path: req.originalUrl || req.url,
      status: res.statusCode,
      durationMs: duration
    });
  });

  next();
}

export function errorHandler(err: Error, req: Request, res: Response, _next: NextFunction): void {
  const requestId = res.locals.requestId || req.requestId;
  logger.error({
    requestId,
    message: err.message,
    stack: err.stack
  });
  res.status(500).json({
    error: "internal_error",
    ...(requestId ? { requestId } : {})
  });
}
