import "dotenv/config";
import { createApp } from "./app";
import { createLLMClientFromEnv } from "../llm/factory";
import { logger } from "../server/logger";
import { createStoreFromEnv } from "../storage";

const PORT = Number(process.env.PORT ?? 3000);

function main() {
  const { client, provider, modelHint, keySource } = createLLMClientFromEnv();
  const store = createStoreFromEnv();
  logger.info({
    source: "store",
    storage: "sqlite",
    dbPath: process.env.UF_DB_PATH
  });
  const app = createApp({ llmClient: client, store, modelHint, llmProvider: provider });
  logger.info({
    source: "llm",
    provider,
    model: modelHint,
    keySource: keySource ?? "unknown"
  });

  app.listen(PORT, () => {
    logger.info({
      source: "http-server",
      event: "started",
      port: PORT
    });
  });
}

main();
