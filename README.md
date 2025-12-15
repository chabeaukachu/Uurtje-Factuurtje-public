Uurtje-Factuurtje – AI Factuur-Assistent
========================================

Planning and backlog live here so we can pick up work incrementally.

Key docs
--------
- Guardrails: `AGENTS.md`
- Plan & working model: `docs/PLAN.md`
- Backlogs: `docs/BACKLOG.md`, `docs/PHASE2_BACKLOG.md`, `docs/PHASE3_BACKLOG.md`
- Roadmap/phases: `docs/ROADMAP.md`
- Decisions: `docs/DECISIONS.md`
- Tech debt notes: `docs/TECH_DEBT.md`

How to work with the AI dev team
--------------------------------
- Ask for “PLAN ONLY for <task>” to get a plan (no code).
- Ask for “IMPLEMENT P1-T0X” to execute specific backlog tasks.
- Ask for “REVIEW <diff/file>” for code review.
- Ask for “TESTS ONLY for <module>” for test plans/skeletons.

Setup commands
--------------
- `make install` – install dependencies
- `make lint` / `make format` / `make format-fix`
- `make test` / `make test-watch`
- `make build`
- `make run` (dev placeholder)

Current status
--------------
- Domain models and deterministic VAT/totals logic are implemented (with invoice numbering helper).
- LLM draft pipeline is implemented; runtime LLM client is a stub (ConsoleLLMClient) and not wired to a real model yet.
- Quote and invoice PDFs work via pdfmake; fonts/vfs fallback is handled.
- HTTP API supports draft + confirm flows and returns base64 PDFs.
- Storage uses `createStoreFromEnv()`; by default SQLite at `./data/factuur.db` (auto-created). Set `UF_DB_PATH` to override.
- Tests are green (`npm test`).

Scope reminders
---------------
- Excluded for MVP: Supabase/RLS, 7–10 year archiving, full bookkeeping, OCR/Vision, cross-border VAT/Peppol/UBL.
- User remains responsible for legal archiving and tax compliance.

Disclaimers (Phase 1)
---------------------
- This tool helps generate quotes and invoices; it is not a full bookkeeping system.
- It does not implement Dutch 7-year archiving (Bewaarplicht) or provide legal/tax advice.
- The user is responsible for data correctness, reviewing PDFs before sending, and complying with tax/archiving laws.
- Public repo hygiene: no secrets/PII are included; `.env` files and runtime data stay local. See `docs/PUBLIC_RELEASE_CHECKLIST.md` for sanitizing steps.

How to run tests
----------------
- `npm install`
- `npm test`

LLM configuration (Phase 2)
---------------------------
- Default LLM client is a stub that will throw if called (Phase 1 behavior).
- To enable OpenAI for draft generation: set `UF_LLM_PROVIDER=openai`, `UF_LLM_API_KEY=<key>` (preferred) or `OPENAI_API_KEY=<key>`, and optionally `UF_LLM_MODEL` (default `gpt-4.1-mini`). The LLM is only used for text → draft JSON; all VAT/totals/numbering stay deterministic in TypeScript.
- Timeout/retry/backoff are configurable via `UF_LLM_TIMEOUT_MS` (default 15000, clamped 5000–300000 for testing), `UF_LLM_MAX_RETRIES` (default 1), and `UF_LLM_BACKOFF_MS` (default 250). Each attempt is logged with provider/model/attempt/duration/status/baseUrl/keySource.
- Temperature: optional `UF_LLM_TEMPERATURE`; only applied to models that support custom temperature (not the mini models). If unsupported, the field is omitted.

How to run the HTTP API (dev)
-----------------------------
- `npm install` (if not already)
- `npx tsx src/server/index.ts`
- Uses `createStoreFromEnv()`: defaults to SQLite at `./data/factuur.db` (auto-created). Set `UF_DB_PATH=/path/to/db.sqlite` to override.
- Default LLM client (ConsoleLLMClient) is a stub and will throw if called; HTTP tests use a fake/mocked LLM.
- Port from `PORT` (default 3000).
- Endpoints:
  - POST /api/settings
  - POST /api/quote/draft
  - POST /api/quote/confirm
  - POST /api/invoice/draft
  - POST /api/invoice/confirm
  - Aliases: /quote/draft, /quote/pdf, /invoice/draft, /invoice/pdf
- Optional HTTP API key: set `UF_API_KEY` to require header `x-api-key`; WhatsApp webhook and /wa/pdf remain public.
- Optional HTTP rate limit: set `UF_HTTP_RATE_LIMIT_MAX_PER_WINDOW` and `UF_HTTP_RATE_LIMIT_WINDOW_SEC` (429 on block). WhatsApp has its own limiter.
- Optional metrics: set `UF_METRICS_LITE_ENABLED=true` to expose `/metrics-lite` JSON snapshot (LLM attempts, WhatsApp webhook/flow/sender, HTTP rate limits). If `UF_API_KEY` is set, `/metrics-lite` also requires `x-api-key`.
- Healthcheck: `GET /health/llm` performs a minimal OpenAI check (uses current key/provider). Returns `{ ok: true }` or `{ ok: false, reason }`. If `UF_API_KEY` is set, it also requires `x-api-key`.

Branding & preview (Phase 2)
----------------------------
- CompanySettings supports optional `logoUrl`, `accentColor`, and `footerNote`. Defaults stay unchanged; when set, PDFs use the accent color for headers, show a footer override, and render the logo URL as text.
- HTML preview (read-only) can be enabled with `UF_HTML_PREVIEW_ENABLED=true`, exposing `GET /preview/:kind/:id` (`kind` is `quote` or `invoice`). If `UF_API_KEY` is set, preview also requires the API key.

Data handling & privacy
-----------------------
- Stores quotes/invoices (including customer details) in SQLite when `UF_DB_PATH` is set; this is operational data, not a legal archive.
- LLM draft requests are sent to the configured provider (e.g., OpenAI) for text → draft JSON; no automatic per-record “forget” beyond retention/cleanup.
- Optional cleanup: `npm run cli -- cleanup <days>` deletes older quotes/invoices from SQLite; operator chooses retention periods.
- Compliance remains the operator’s responsibility (legal archiving, GDPR, correctness). PDFs include a footer reminder that the sender remains responsible.

Operations
----------
- See `docs/OPS.md` for environment variables, webhook setup, auth/rate limits, metrics-lite, preview flag, cleanup, and retention notes.

Roadmap / Phases
----------------
- Phase 1: Foundations (core models/calculations, PDFs, HTTP/CLI/WhatsApp stub, logging/tests).
- Phase 2: Robustness (live LLM-ready, tenants/migrations/retention, branding/preview, ops/CI/privacy). See `docs/PHASE2_BACKLOG.md`.
- Phase 3: UX, observability, validation, safety nets (planning). See `docs/ROADMAP.md` and `docs/PHASE3_BACKLOG.md`.

Next steps
----------
- Phase 2+: wire a real LLM client, add richer UIs (web/WhatsApp live), and consider extended VAT/archiving features.
- Optionally harden logging/monitoring and add coverage thresholds in CI.

CLI (Phase 1)
-------------
- Uses JSON inputs (no live LLM): `npm run cli -- <command> <file.json>`
- Commands:
  - `settings path/to/settings.json` (CompanySettings)
  - `quote path/to/quote-input.json` (customer/items/date/optional currency/language)
  - `invoice path/to/invoice-input.json` (customer/items/invoiceDate/dueDate/optional invoiceNumber)
- Storage: default SQLite at `./data/factuur.db` (auto-created). Override with `UF_DB_PATH` if needed.
- Output: PDFs written to `./out/cli-quote-<timestamp>.pdf` or `./out/cli-invoice-<invoiceNumber>.pdf`.

Example JSON snippets
---------------------
- settings.json
```json
{
  "name": "Studio Oranje",
  "address": { "street": "Damrak 1", "postalCode": "1012LG", "city": "Amsterdam" },
  "kvkNumber": "12345678",
  "vatId": "NL123456789B01",
  "iban": "NL00BANK0123456789",
  "email": "info@studio-oranje.nl"
}
```
- quote-input.json
```json
{
  "customer": { "name": "Klant BV" },
  "items": [
    { "description": "Schilderwerk woonkamer", "quantity": 8, "unitPriceExcl": 50, "vatRate": 21 }
  ],
  "date": "2025-12-01",
  "currency": "EUR",
  "language": "nl"
}
```
- invoice-input.json
```json
{
  "customer": { "name": "Klant BV" },
  "items": [
    { "description": "Schilderwerk woonkamer", "quantity": 8, "unitPriceExcl": 50, "vatRate": 21 }
  ],
  "invoiceDate": "2025-12-01",
  "dueDate": "2025-12-31",
  "currency": "EUR",
  "language": "nl"
}
```

WhatsApp (stub, Phase 1)
------------------------
- There is a stub module at `src/interface/whatsapp.ts` with intent parsing (“instellingen”, “offerte”, “factuur”) and suggested replies.
- Phase 2 webhook intake (P2-T03): `GET /webhook/whatsapp` for verification (uses `WHATSAPP_VERIFY_TOKEN`) and `POST /webhook/whatsapp` for incoming text messages; it currently parses intent/reply and returns `{ ok: true, intent }` without calling Meta outbound (that comes later).
- Phase 2 outbound sender (P2-T04): utility to send simple text messages via WhatsApp Cloud API using `WHATSAPP_CLOUD_ACCESS_TOKEN`, `WHATSAPP_CLOUD_PHONE_NUMBER_ID`, optional `WHATSAPP_CLOUD_API_VERSION` (default v20.0), and optional `WHATSAPP_HTTP_TIMEOUT_MS`. It is not yet wired into the flow; no media/templates.
- Phase 2 flow wiring (P2-T05/T06): WhatsApp conversation flow does preview → confirm → PDF and, on confirmation, sends a PDF link built from `UF_PUBLIC_BASE_URL` (fallbacks to relative `/wa/pdf/:id` when not set).
- Future work: wire outbound sender + full preview→confirm→PDF flow.
- Timeouts/LLM errors: user gets a friendly timeout/error message; state remains usable.
- WhatsApp token expiry: 401/errorCode 190 is logged as `whatsapp_access_token_expired`; user gets a friendly message to reconfigure the WhatsApp link.

Logging & errors
----------------
- Each request gets a `requestId` (from header `x-request-id` or generated) and request logging is emitted as JSON to console.
- Unhandled errors return `{ error: "internal_error", requestId }` and are logged with stack traces (logs only).
- Logging verbosity can be controlled via `LOG_LEVEL` (`debug`, `info`, `warn`, `error` – default `info`).

API/CLI disclaimer note
-----------------------
- API/CLI outputs are helper tools; users must validate generated data and handle their own archiving.

WhatsApp flow (Phase 2+)
------------------------
- Greeting + menu (“offerte of factuur?”) on first/idle/reset.
- Ambiguous intent → asks explicitly; clear “offerte/factuur” → starts collecting details.
- Collects details form-achtig: klantnaam + items minimaal; optioneel adres/email/dates; accepts free-form and pasted conversations.
- Preview shows type, klant, items, totals, missingFields; menu: bevestigen / aanpassen (stuur extra info) / annuleer.
- Na PDF: link + opties: nieuwe offerte / nieuwe factuur / stoppen.
- Resets: “reset/opnieuw/nieuw gesprek” of na >45 min inactiviteit.
- Duplicate WhatsApp message IDs are ignored (idempotent intake).
- WhatsApp token verlopen? Herkenbaar via logevent `whatsapp_access_token_expired` (status 401 / code 190). Los dit op door het access token in Meta te verversen en de env vars bij te werken; daarna de server herstarten.

CI / Automation
---------------
- GitHub Actions runs `npm test` on every push and pull request (see `.github/workflows/ci.yml`).

Phase 2 (planned)
-----------------
- Phase 1 core is complete. Phase 2 focuses on WhatsApp-first UX with a live OpenAI client, keeping deterministic totals and preview → confirm → PDF flows.
- See `docs/PHASE2_BACKLOG.md` for the Phase 2 epics/tasks. No full bookkeeping, no legal archive, no cross-border VAT/Peppol/UBL.
