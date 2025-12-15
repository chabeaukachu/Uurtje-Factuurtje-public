import type { LLMClient } from "./client";
import type { LLMProvider } from "./factory";

function isTimeoutError(err: unknown): boolean {
  const status = (err as { status?: string }).status;
  if (status === "timeout") return true;
  const msg = err instanceof Error ? err.message : String(err);
  return msg.toLowerCase().includes("timeout");
}

export async function checkLlmHealth(
  client: LLMClient,
  opts?: { provider?: LLMProvider; modelHint?: string }
): Promise<{ ok: boolean; reason?: string }> {
  if (opts?.provider && opts.provider !== "openai") {
    return { ok: false, reason: "not_configured" };
  }

  try {
    await client.call({
      system: "You are a minimal healthcheck. Reply with OK.",
      user: "Return the word OK.",
      modelHint: opts?.modelHint
    });
    return { ok: true };
  } catch (err) {
    if (isTimeoutError(err)) {
      return { ok: false, reason: "timeout" };
    }
    const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    if (msg.includes("unauthorized") || msg.includes("api key") || msg.includes("401")) {
      return { ok: false, reason: "unauthorized" };
    }
    return { ok: false, reason: "llm_error" };
  }
}
