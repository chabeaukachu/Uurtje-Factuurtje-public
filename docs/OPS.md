AI Factuur-Assistent – Ops Runbook
=================================

Overview
--------
- Small service for drafting quotes/invoices from free text (LLM-assisted), generating PDFs, and exposing WhatsApp + HTTP interfaces.
- Not a legal archive or full bookkeeping system; totals/numbering stay deterministic in TypeScript.

Environments & Configuration
----------------------------
- LLM: `UF_LLM_PROVIDER=openai`, `OPENAI_API_KEY`, optional `UF_LLM_MODEL` (default gpt-4.1-mini), `UF_LLM_TIMEOUT_MS`, `UF_LLM_MAX_RETRIES`, `UF_LLM_BACKOFF_MS`, `UF_LLM_TEMPERATURE` (ignored for mini models).
- WhatsApp: webhook verification via `WHATSAPP_VERIFY_TOKEN`; outbound sender uses `WHATSAPP_CLOUD_ACCESS_TOKEN`, `WHATSAPP_CLOUD_PHONE_NUMBER_ID`, optional `WHATSAPP_CLOUD_API_VERSION` (default v20.0), `WHATSAPP_HTTP_TIMEOUT_MS`.
- HTTP auth/rate limiting: `UF_API_KEY` protects HTTP routes (including preview/metrics-lite when enabled). Rate limits via `UF_HTTP_RATE_LIMIT_MAX_PER_WINDOW` / `UF_HTTP_RATE_LIMIT_WINDOW_SEC`; WhatsApp per-sender limits via `UF_WA_RATE_LIMIT_MAX_PER_WINDOW` / `UF_WA_RATE_LIMIT_WINDOW_SEC`.
- Storage: `UF_DB_PATH` enables SQLite persistence; otherwise in-memory. Migrations run automatically (schema_meta versioning, tenant_id columns).
- Metrics: enable `/metrics-lite` with `UF_METRICS_LITE_ENABLED=true`; requires API key if `UF_API_KEY` is set.
- HTML preview: `UF_HTML_PREVIEW_ENABLED=true` enables `GET /preview/:kind/:id`; respects API key when configured.
- Cleanup: `npm run cli -- cleanup <days>` deletes old quotes/invoices in SQLite (optional tenant filter at storage level).

Running the Service
-------------------
- Local dev: `npm install`, `npm run dev:http`; sample curl: POST `/api/settings`, `/api/quote/draft`, `/api/quote/confirm`.
- Production-ish: build/start via Node 20; run behind a reverse proxy/TLS terminator; set envs above explicitly.

Monitoring & Logs
-----------------
- Structured JSON logs with `level`, `source`, `requestId`, route/status. Errors bubble through central error handler.
- `/metrics-lite` (when enabled) exposes counters for LLM attempts, WhatsApp webhook/flow/sender, and HTTP rate limits.

Backups & Retention
-------------------
- SQLite: back up the DB file at the filesystem level; migrations are idempotent.
- Retention: use `npm run cli -- cleanup <days>` to remove old quotes/invoices (optional tenant filter); this is a convenience cleanup, not legal archiving.

WhatsApp & Webhook Ops
----------------------
- Configure webhook URL + `WHATSAPP_VERIFY_TOKEN`; 403 indicates invalid token during verification.
- Webhook respects per-sender rate limits; rate-limited users receive a friendly message or sender-not-configured log.
- Sender config optional: without sender envs, messages log locally; with sender envs, outbound errors are logged and surfaced as whatsapp_send_error in flow responses.

Known Limitations
-----------------
- LLM drafts can fail (llm_error/json_error/validation_error); HTTP returns 4xx/5xx accordingly; WhatsApp flow surfaces errors and may return whatsapp_send_error.
- No legal archive, GDPR deletion workflows, or full audit trails; operator is responsible for compliance, retention choices, and correctness of invoices/quotes.
