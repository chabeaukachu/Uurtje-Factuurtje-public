import { logger } from "../server/logger";
import { metrics } from "../server/metrics";

export interface WhatsAppSenderConfig {
  accessToken: string;
  phoneNumberId: string;
  apiVersion: string;
  timeoutMs?: number;
}

export interface WhatsAppSender {
  sendText(msg: WhatsAppTextMessage): Promise<WhatsAppSendResult>;
}

export interface WhatsAppTextMessage {
  to: string;
  body: string;
}

export interface WhatsAppSendResult {
  success: boolean;
  messageId?: string;
  errorCode?: string;
  errorMessage?: string;
  httpStatus?: number;
  tokenError?: boolean;
}

const DEFAULT_API_VERSION = "v20.0";
const DEFAULT_TIMEOUT_MS = 10000;

function parseNumberEnv(name: string, defaultValue: number): number {
  const raw = process.env[name];
  if (!raw) return defaultValue;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`WhatsApp send timeout after ${timeoutMs}ms`)), timeoutMs);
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

async function readErrorBody(res: Response): Promise<{ message?: string; code?: string; raw?: string }> {
  try {
    const json = (await res.json()) as { error?: { message?: string; code?: string } };
    if (json && typeof json === "object") {
      return { message: json.error?.message, code: json.error?.code };
    }
  } catch {
    // fall through to text
  }
  try {
    const text = await res.text();
    return { raw: text, message: text };
  } catch {
    return {};
  }
}

class WhatsAppSenderImpl implements WhatsAppSender {
  constructor(private readonly config: Required<WhatsAppSenderConfig>) {}

  async sendText(msg: WhatsAppTextMessage): Promise<WhatsAppSendResult> {
    const url = `https://graph.facebook.com/${this.config.apiVersion}/${this.config.phoneNumberId}/messages`;
    const body = JSON.stringify({
      messaging_product: "whatsapp",
      to: msg.to,
      type: "text",
      text: { body: msg.body }
    });

    try {
      const res = await withTimeout(
        fetch(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.config.accessToken}`,
            "Content-Type": "application/json"
          },
          body
        }),
        this.config.timeoutMs
      );

      if (!res.ok) {
        const errorInfo = await readErrorBody(res);
        const tokenError =
          res.status === 401 ||
          errorInfo.code === "190" ||
          (errorInfo.message && errorInfo.message.toLowerCase().includes("access token"));
        logger.error({
          source: "whatsapp-sender",
          to: msg.to,
          status: res.status,
          errorCode: errorInfo.code,
          errorMessage: errorInfo.message,
          reason: tokenError ? "whatsapp_access_token_expired" : undefined
        });
        metrics.recordWhatsAppSender({ success: false });
        return {
          success: false,
          httpStatus: res.status,
          errorCode: errorInfo.code,
          errorMessage: errorInfo.message ?? errorInfo.raw,
          tokenError
        };
      }

      let data: any;
      try {
        data = await res.json();
      } catch (err) {
        logger.error({
          source: "whatsapp-sender",
          to: msg.to,
          status: "parse_error",
          errorMessage: err instanceof Error ? err.message : String(err)
        });
        return {
          success: false,
          httpStatus: res.status,
          errorMessage: "Failed to parse WhatsApp response"
        };
      }

      const messageId: string | undefined = data?.messages?.[0]?.id;
      logger.info({
        source: "whatsapp-sender",
        to: msg.to,
        status: "ok",
        messageId
      });
      metrics.recordWhatsAppSender({ success: true });

      return { success: true, messageId };
    } catch (err) {
      const msgText = err instanceof Error ? err.message : String(err);
      const tokenError = msgText.toLowerCase().includes("access token");
      logger.error({
        source: "whatsapp-sender",
        to: msg.to,
        status: "error",
        errorMessage: msgText,
        reason: tokenError ? "whatsapp_access_token_expired" : undefined
      });
      metrics.recordWhatsAppSender({ success: false });
      return {
        success: false,
        errorMessage: msgText,
        tokenError
      };
    }
  }
}

export function createWhatsAppSender(config: WhatsAppSenderConfig): WhatsAppSender {
  const resolvedConfig: Required<WhatsAppSenderConfig> = {
    ...config,
    apiVersion: config.apiVersion || DEFAULT_API_VERSION,
    timeoutMs: config.timeoutMs ?? DEFAULT_TIMEOUT_MS
  };
  return new WhatsAppSenderImpl(resolvedConfig);
}

export function createWhatsAppSenderFromEnv(): WhatsAppSender | null {
  const accessToken = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID;
  if (!accessToken || !phoneNumberId) {
    return null;
  }
  const apiVersion = process.env.WHATSAPP_CLOUD_API_VERSION || DEFAULT_API_VERSION;
  const timeoutMs = parseNumberEnv("WHATSAPP_HTTP_TIMEOUT_MS", DEFAULT_TIMEOUT_MS);
  return createWhatsAppSender({ accessToken, phoneNumberId, apiVersion, timeoutMs });
}
