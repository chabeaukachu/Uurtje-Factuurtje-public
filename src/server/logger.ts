type LogLevel = "debug" | "info" | "warn" | "error";

const levelOrder: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40
};

const configuredLevel = (process.env.LOG_LEVEL as LogLevel | undefined) ?? "info";
const threshold = levelOrder[configuredLevel] ?? levelOrder.info;

function shouldLog(level: LogLevel): boolean {
  return levelOrder[level] >= threshold;
}

function baseLog(level: LogLevel, obj: Record<string, unknown>): void {
  const payload = { level, ...obj };
  const line = JSON.stringify(payload);
  if (level === "error" || level === "warn") {
    // eslint-disable-next-line no-console
    console.error(line);
  } else {
    // eslint-disable-next-line no-console
    console.log(line);
  }
}

export const logger = {
  debug: (obj: Record<string, unknown>): void => {
    if (shouldLog("debug")) baseLog("debug", obj);
  },
  info: (obj: Record<string, unknown>): void => {
    if (shouldLog("info")) baseLog("info", obj);
  },
  warn: (obj: Record<string, unknown>): void => {
    if (shouldLog("warn")) baseLog("warn", obj);
  },
  error: (obj: Record<string, unknown>): void => {
    if (shouldLog("error")) baseLog("error", obj);
  }
};
