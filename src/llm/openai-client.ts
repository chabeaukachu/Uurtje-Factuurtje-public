import { logger } from "../server/logger";
import type { LLMClient } from "./client";
import { metrics } from "../server/metrics";

export type OpenAIKeySource = "UF_LLM_API_KEY" | "OPENAI_API_KEY" | "unknown";

type ChatMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string | Array<{ type: string; text?: string }> };

type AttemptStatus = "ok" | "timeout" | "http_error" | "parse_error" | "unknown_error";

const OPENAI_CHAT_COMPLETIONS_URL = "https://api.openai.com/v1/chat/completions";
export const DEFAULT_OPENAI_MODEL = "gpt-4.1-mini";
export const DEFAULT_LLM_TIMEOUT_MS = 15000;
export const DEFAULT_LLM_MAX_RETRIES = 1; // 1 retry => 2 attempts total
export const DEFAULT_LLM_BACKOFF_MS = 250;

function modelSupportsCustomTemperature(model: string): boolean {
  const lower = model.toLowerCase();
  return !lower.includes("mini");
}

function getConfiguredTemperature(model: string): number | undefined {
  if (!modelSupportsCustomTemperature(model)) {
    return undefined;
  }
  const raw = process.env.UF_LLM_TEMPERATURE;
  if (!raw) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function extractContent(data: unknown): string | undefined {
  const choice = (data as { choices?: Array<{ message?: { content?: unknown } }> })?.choices?.[0];
  const content = choice?.message?.content;

  if (typeof content === "string") {
    return content;
  }

  if (Array.isArray(content)) {
    const textParts = content
      .map((part) => (part && typeof part === "object" ? (part as { type?: string; text?: string }).text : undefined))
      .filter((v): v is string => typeof v === "string");
    if (textParts.length > 0) {
      return textParts.join("");
    }
  }

  return undefined;
}

async function safeReadText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch (err) {
    return `failed to read response body: ${err instanceof Error ? err.message : String(err)}`;
  }
}

function makeError(message: string, status: AttemptStatus): Error & { status: AttemptStatus } {
  const err = new Error(message) as Error & { status: AttemptStatus };
  err.status = status;
  return err;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(makeError(`OpenAI request timed out after ${timeoutMs}ms`, "timeout"));
    }, timeoutMs);

    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export interface OpenAIClientOptions {
  apiKey: string;
  defaultModel?: string;
  baseUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
  backoffMs?: number;
  keySource?: OpenAIKeySource;
}

/**
 * OpenAI chat client that satisfies LLMClient.
 * Focused on text -> JSON draft generation; no math or totals here.
 */
export class OpenAIClient implements LLMClient {
  private readonly apiKey: string;
  private readonly defaultModel: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly backoffMs: number;
  private readonly keySource: OpenAIKeySource;

  constructor(options: OpenAIClientOptions) {
    this.apiKey = options.apiKey;
    this.defaultModel = options.defaultModel ?? DEFAULT_OPENAI_MODEL;
    this.baseUrl = options.baseUrl ?? OPENAI_CHAT_COMPLETIONS_URL;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_LLM_TIMEOUT_MS;
    this.maxRetries = options.maxRetries ?? DEFAULT_LLM_MAX_RETRIES;
    this.backoffMs = options.backoffMs ?? DEFAULT_LLM_BACKOFF_MS;
    this.keySource = options.keySource ?? "unknown";
  }

  private logAttempt(args: {
    attempt: number;
    maxAttempts: number;
    durationMs: number;
    status: AttemptStatus;
    model: string;
    errorMessage?: string;
  }): void {
    const base = {
      provider: "openai",
      model: args.model,
      attempt: args.attempt,
      maxAttempts: args.maxAttempts,
      durationMs: args.durationMs,
      status: args.status,
      timeoutMs: this.timeoutMs,
      baseUrl: this.baseUrl,
      keySource: this.keySource
    };
    if (args.status === "ok") {
      logger.info(base);
      metrics.recordLlmAttempt({ model: args.model, status: "ok", durationMs: args.durationMs });
    } else {
      logger.error({
        ...base,
        errorMessage: args.errorMessage
      });
      metrics.recordLlmAttempt({ model: args.model, status: "error", durationMs: args.durationMs });
    }
  }

  private async performFetch(body: string, model: string): Promise<Response> {
    return fetch(this.baseUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`
      },
      body
    });
  }

  async call(prompt: { system: string; user: string; modelHint?: string }): Promise<string> {
    const model = prompt.modelHint ?? this.defaultModel;
    const messages: ChatMessage[] = [
      { role: "system", content: prompt.system },
      { role: "user", content: prompt.user }
    ];

    const requestBody: Record<string, unknown> = {
      model,
      messages
    };

    const configuredTemp = getConfiguredTemperature(model);
    if (typeof configuredTemp === "number") {
      requestBody.temperature = configuredTemp;
    }

    const payload = JSON.stringify(requestBody);

    const maxAttempts = Math.max(1, this.maxRetries + 1);
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const start = Date.now();
      try {
        const response = await withTimeout(this.performFetch(payload, model), this.timeoutMs);

        if (!response.ok) {
          const text = await safeReadText(response);
          throw makeError(`OpenAI request failed (${response.status}): ${text}`, "http_error");
        }

        let data: unknown;
        try {
          data = (await response.json()) as unknown;
        } catch (err) {
          throw makeError(`Failed to parse OpenAI response JSON: ${err instanceof Error ? err.message : err}`, "parse_error");
        }

        const content = extractContent(data);
        if (!content) {
          throw makeError("OpenAI response missing content", "parse_error");
        }

        const durationMs = Date.now() - start;
        this.logAttempt({ attempt, maxAttempts, durationMs, status: "ok", model });
        return content;
      } catch (err) {
        lastError = err;
        const durationMs = Date.now() - start;
        const status: AttemptStatus = (err as { status?: AttemptStatus }).status ?? "unknown_error";
        this.logAttempt({
          attempt,
          maxAttempts,
          durationMs,
          status,
          model,
          errorMessage: err instanceof Error ? err.message : String(err)
        });

        const remaining = maxAttempts - attempt;
        if (remaining > 0) {
          if (this.backoffMs > 0) {
            await delay(this.backoffMs);
          }
          continue;
        }
        const message =
          err instanceof Error
            ? `OpenAI call failed after ${maxAttempts} attempt(s): ${err.message}`
            : `OpenAI call failed after ${maxAttempts} attempt(s)`;
        throw makeError(message, status);
      }
    }

    // Should be unreachable, but TypeScript requires a return/throw.
    throw makeError("OpenAI call failed unexpectedly", "unknown_error");
  }
}
