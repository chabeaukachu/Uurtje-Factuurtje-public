import type { Request, Response, NextFunction } from "express";
import { logger } from "../logger";

export function createApiKeyAuthMiddlewareFromEnv() {
  const apiKey = process.env.UF_API_KEY;
  if (!apiKey) {
    return (_req: Request, _res: Response, next: NextFunction) => next();
  }

  return (req: Request, res: Response, next: NextFunction) => {
    const headerKey = req.header("x-api-key");
    if (!headerKey || headerKey !== apiKey) {
      logger.warn({ source: "http-auth", reason: "invalid_api_key", path: req.path });
      return res.status(401).json({ error: "unauthorized" });
    }
    return next();
  };
}
