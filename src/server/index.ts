import { createApp } from "../http/app";
import { createStoreFromEnv } from "../storage";
import { createLLMClientFromEnv } from "../llm/factory";

const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;

const store = createStoreFromEnv();
const llmConfig = createLLMClientFromEnv();
const app = createApp({ llmClient: llmConfig.client, modelHint: llmConfig.modelHint, store });

app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`ai-factuur-assistent HTTP API listening on port ${PORT}`);
  // eslint-disable-next-line no-console
  console.log(
    process.env.UF_DB_PATH
      ? `Using SQLite store at ${process.env.UF_DB_PATH}`
      : "Using in-memory store (UF_DB_PATH not set)"
  );
});
