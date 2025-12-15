THOUGHTS / EXEC SUMMARY
-----------------------
- Phase 2 focuses on a WhatsApp-first, LLM-powered experience built on the stable Phase 1 core. No full bookkeeping, no legal archive, no cross-border VAT.
- Epics cover runtime LLM integration, live WhatsApp Cloud wiring (webhook + sender), validation/UX polish, auth/rate limiting, observability/metrics, optional tenant prelude, storage hardening, lightweight web preview, CI/quality gates, docs/ops, and small PDF branding tweaks.
- Tasks (P2-T0x) are small, testable, and avoid scope creep; preview → confirm → PDF remains mandatory.
- Status: Completed (all P2-Txx marked Done; CI green). Future improvements move to docs/PHASE3_BACKLOG.md.

PHASE 1 — COMPLETE (REFERENCE)
------------------------------
- P1-T01 Bootstrap (Node/TS tooling) — Done
- P1-T02 Domain models — Done
- P1-T03 Deterministic calculations (VAT/totals, numbering) — Done
- P1-T04 LLM draft schemas — Done
- P1-T05 DraftService + prompts (stubbed runtime) — Done
- P1-T06 Quote PDF — Done
- P1-T07 Invoice PDF — Done
- P1-T08 Storage (in-memory + SQLite + factory) — Done
- P1-T09 HTTP API (draft+confirm, aliases) — Done
- P1-T10 CLI (settings/quote/invoice JSON → PDF) — Done
- P1-T11 WhatsApp stub (intents, replies) — Done
- P1-T12 Logging/error handler (requestId, JSON logs) — Done
- P1-T13 Disclaimers (README + PDF footer) — Done
- P1-T14 Tests/Coverage/CI — Done

PHASE 2 — OVERVIEW (WhatsApp-first UX + Live LLM)
-------------------------------------------------
- Primary surfaces: WhatsApp + HTTP/CLI (no web dashboard, no fancy SaaS).
- Live OpenAI client powers draft JSON; all arithmetic remains deterministic in TS.
- Debuggability over “magic”: errors/retries/rate limits are visible in logs/metrics.
- Out of scope: full bookkeeping, legal archive, cross-border VAT/Peppol/UBL, heavy multi-tenant SaaS.

EPICS & TASKS (Phase 2)
-----------------------

P2-E01 — Runtime LLM Integration (OpenAI)

- P2-T01: OpenAI client & config  
  - Description: Add real OpenAI client with env-driven keys/models; timeouts/retries hooks; keep draft-only, no math. Env: `UF_LLM_PROVIDER=openai`, `OPENAI_API_KEY`, `UF_LLM_MODEL` (default `gpt-4.1-mini`).  
  - Inputs: src/llm/schema.ts, src/llm/service.ts, logger.  
  - Outputs: src/llm/openai-client.ts; env vars; docs; tests mocking OpenAI.  
  - Acceptance: DraftService can use OpenAI via config; errors map to llm_error/json_error/validation_error.
  - Status: Done - OpenAI client/env wiring with retries/metrics/tests; default model set to gpt-4.1-mini per spec.

- P2-T02: Timeout/retry policy & logging  
  - Description: Configurable timeouts/retries/backoff; log latency/retries; surface status in errors.  
  - Inputs: logger; OpenAI client.  
  - Outputs: config knobs; logs; tests for timeout/retry branches.  
  - Acceptance: Timeouts/retries configurable; logs include latency and retry data; tests cover these branches.
  - Status: Done - OpenAI client includes timeout/retry/backoff controls with logging/metrics and dedicated tests for success, timeout, and retry paths.

P2-E02 — WhatsApp Cloud Integration (Webhook + Sender + Flows)

- P2-T03: WhatsApp webhook route  
  - Description: Add Express webhook verification + intake; map intents via existing parser; enforce preview → confirm.  
  - Inputs: http/app.ts; interface/whatsapp.ts; UX flow doc.  
  - Outputs: route handler; tests with node-mocks-http; docs/runbook.  
  - Acceptance: Verification works; messages map to intents; tests green.
  - Status: Done - GET verification + POST intake implemented in src/http/app.ts with intent handling and rate limit hook; tests cover verification, handling, ignore, and rate limit cases.

- P2-T04: WhatsApp outbound sender  
  - Description: Utility to POST messages to WhatsApp Cloud API (text/link preferred over base64); handle errors.  
  - Inputs: logger; env placeholders.  
  - Outputs: sender module; tests with HTTP mocks; docs.  
  - Acceptance: Correct payload shape; success/error handled; tests cover both.
  - Status: Done - Sender implemented with timeout/error handling and metrics in src/interface/whatsapp-sender.ts; tests mock HTTP success/failure/timeout and env factory.

- P2-T05: WhatsApp flow wiring (preview → confirm → PDF)  
  - Description: Conversational flow: text → draft (OpenAI) → preview → confirm → PDF link; settings check; per-sender rate limit.  
  - Inputs: DraftService; storage; PDFs; logger.  
  - Outputs: flow handler; tests with mocked DraftService/PDF.  
  - Acceptance: Preview+confirm enforced; missing settings handled; rate limit in place; tests cover happy/error.
  - Status: Done - src/interface/whatsapp-flow.ts implements preview/confirm, PDF link storage, and settings guard; wired via webhook with rate limiter; tests cover happy path, missing settings, cancel/error, public base URL, and no-sender mode.

P2-E03 — Validation & UX Polish (HTTP/CLI/WhatsApp)

- P2-T06: Input validation & messages  
  - Description: Stricter confirm payload validation; clearer errors for HTTP/CLI; keep schema aligned. (WhatsApp flow now sends PDF links via `/wa/pdf/:id`, using `UF_PUBLIC_BASE_URL` when set.)  
  - Inputs: http/app.ts; scripts/cli.ts; zod schemas.  
  - Outputs: validation helpers/messages; tests for invalid payloads.  
  - Acceptance: Invalid inputs → clear 400/exit code 1; tests cover edge cases.
  - Status: Done - Zod validation tightened for HTTP confirm/CLI payloads with explicit 400/exit code 1 paths; tests cover invalid confirm payloads and CLI JSON.

- P2-T07: Confidence/missing_fields surfacing  
  - Description: Propagate draft confidence/missing_fields in HTTP/WhatsApp replies; no LLM math.  
  - Inputs: draft schemas; WhatsApp replies; HTTP responses.  
  - Outputs: enriched responses; tests ensuring propagation.  
  - Acceptance: Fields appear when present; tests assert propagation.
  - Status: Done - WhatsApp previews now surface missing fields + confidence; HTTP already returns draft fields; tests assert propagation.

P2-E04 — Auth & Rate Limiting (Lite)

- P2-T08: API key auth (optional)  
  - Description: Optional API key check for HTTP routes; off by default. Implemented via `UF_API_KEY` + header `x-api-key`; WhatsApp webhook/PDF remain public.  
  - Inputs: http/app.ts; logger; env.  
  - Outputs: middleware; tests; docs.  
  - Acceptance: When enabled, missing/invalid key → 401; tests cover on/off.
  - Status: Done - API key middleware is applied to HTTP routes and metrics-lite; tests cover missing/invalid/correct keys.

- P2-T09: Basic rate limiting  
  - Description: Lightweight limiter per IP/sender; apply to HTTP + WhatsApp webhook; configurable. HTTP limiter via `UF_HTTP_RATE_LIMIT_MAX_PER_WINDOW`/`UF_HTTP_RATE_LIMIT_WINDOW_SEC`; WhatsApp limiter handled separately in Phase 2.  
  - Inputs: HTTP app; WhatsApp route.  
  - Outputs: limiter middleware; tests; docs.  
  - Acceptance: Exceeding limit → 429; tests assert counters/reset.
  - Status: Done - HTTP limiter middleware and WhatsApp per-sender limiter implemented with env knobs; tests cover HTTP 429 behavior, IP separation, limiter resets, and webhook rate-limit responses.

P2-E05 — Observability & Metrics

- P2-T10: LLM/WhatsApp metrics/log fields  
  - Description: Log latency/status/model for LLM; send/recv status for WhatsApp; optional simple metrics endpoint. Implemented via in-memory metrics registry + `/metrics-lite` (enable with `UF_METRICS_LITE_ENABLED`, API-key protected if `UF_API_KEY` set).  
  - Inputs: logger; middleware; sender/client modules.  
  - Outputs: log fields; optional /metrics-lite; tests for emitted fields.  
  - Acceptance: Logs include latency/status; tests assert fields.
  - Status: Done - Metrics registry + /metrics-lite flag in src/server/metrics.ts and src/http/app.ts; OpenAI client and WhatsApp sender/webhook record metrics and log status; endpoint has coverage in tests/http/metrics-lite.test.ts.

- P2-T11: Error taxonomy & mapping  
  - Description: Clarify error codes/messages for LLM/WhatsApp; map to HTTP/WhatsApp replies; keep draft errors consistent.  
  - Inputs: error handler; DraftService; WhatsApp flow.  
  - Outputs: mapping doc; tests for error responses.  
  - Acceptance: Known errors map to stable codes/messages; tests cover llm_error/json_error/validation_error and WhatsApp send errors.
  - Status: Done - Draft/HTTP errors map to 502/400 with tests; WhatsApp flow attaches error codes (LLM/validation/send) and send failures are surfaced/tests.

P2-E06 — Optional Tenant Prelude (small)

- P2-T12: Optional tenantId plumbing  
  - Description: Add optional tenantId field; no heavy multi-tenant auth/DB split.  
  - Inputs: models; storage; HTTP/CLI payloads.  
  - Outputs: optional tenantId support; tests for presence/absence.  
  - Acceptance: Round-trips when provided; defaults unchanged.
  - Status: Done - tenantId is optional on stored models with SQLite columns; save/list retain tenant when provided; defaults unchanged.

P2-E07 — Storage Hardening

- P2-T13: Migrations/versioning  
  - Description: Add simple migration/version table; document steps; keep non-archival stance.  
  - Inputs: sqlite store; docs.  
  - Outputs: migration script/table; docs; tests with temp DB.  
  - Acceptance: Migrations idempotent; version recorded; tests pass.
  - Status: Done - schema_meta table tracks versions; migrations upgrade existing DBs and add tenant columns; tests cover fresh/upgrade/idempotent paths.

- P2-T14: Retention/cleanup  
  - Description: Configurable retention for stored quotes/invoices (non-archival); cleanup function/command.  
  - Inputs: storage; CLI/HTTP optional trigger.  
  - Outputs: cleanup utilities; tests.  
  - Acceptance: Cleanup removes old records per config; tests validate.
  - Status: Done - SQLite store supports delete-older-than (with optional tenant filter) plus CLI `cleanup <days>` entrypoint; tests cover deletions.

P2-E08 — Web/HTTP Preview Stub (Optional)

- P2-T15: Minimal HTML preview (feature-flag)  
  - Description: Simple preview page for draft/confirm; no full web app.  
  - Inputs: HTTP app; drafts.  
  - Outputs: small view; flag; docs.  
  - Acceptance: Flag on → renders preview; off → unchanged; tests for flag.
  - Status: Done - Feature-flagged `/preview/:kind/:id` HTML route reuses API key auth; shows supplier/customer/items/totals; tests cover enabled/disabled/auth/not-found.

P2-E09 — PDF Branding Tweaks (Optional)

- P2-T16: Logo/accent/footer override  
  - Description: Allow logo URL/accent color/footer override via settings; keep simple.  
  - Inputs: PDF shared helpers; settings.  
  - Outputs: optional overrides; tests for defaults/overrides.  
  - Acceptance: Defaults unchanged; overrides applied when provided.
  - Status: Done - CompanySettings supports accentColor/footerNote; PDFs apply accent color/footer overrides and render logoUrl as text placeholder; tests cover defaults/overrides.

P2-E10 — CI/Quality Gates

- P2-T17: CI lint + coverage thresholds  
  - Description: Add lint + coverage thresholds to GitHub Actions; optional pre-commit doc.  
  - Inputs: package.json scripts; .github/workflows/ci.yml.  
  - Outputs: updated workflow; docs.  
  - Acceptance: CI runs lint/test/coverage with thresholds; docs updated.
  - Status: Done - CI runs lint and test:coverage; vitest thresholds added to block significant coverage drops.

P2-E11 — Docs & Ops

- P2-T18: Ops runbook  
  - Description: WhatsApp webhook setup, LLM config, envs, rate limits, auth, data handling limits.  
  - Inputs: README, AGENTS, DECISIONS.  
  - Outputs: docs/OPS.md (or similar); README/AGENTS updates.  
  - Acceptance: Runbook includes env examples, webhook steps, boundaries.
  - Status: Done - docs/OPS.md documents envs, LLM/WhatsApp config, auth/rate limits, metrics-lite, preview flag, cleanup, and retention stance.

P2-E12 — Security/Compliance Notes

- P2-T19: Data handling statement  
  - Description: Document retention stance, no legal archive, user responsibility; minimal PII handling.  
  - Inputs: DECISIONS, README.  
  - Outputs: updated compliance notes.  
  - Acceptance: Docs clearly restate limits and responsibilities.
  - Status: Done - README adds data-handling/privacy note covering scope, LLM calls, optional cleanup, and operator responsibility.

MINI-MILESTONES & ORDER
-----------------------
- M2-1 — Live LLM-ready backend: P2-T01, P2-T02.
- M2-2 — WhatsApp live PoC: P2-T03, P2-T04, P2-T05.
- M2-3 — Product polish & safety: P2-T06, P2-T07, P2-T08, P2-T09.
- M2-4 — Observability & optional tenant prelude: P2-T10, P2-T11, P2-T12 (opt).
- M2-5 — Storage/UI/Docs/CI polish: P2-T13, P2-T14, P2-T15 (opt), P2-T16 (opt), P2-T17, P2-T18, P2-T19.

SCOPE REMINDERS (apply to all tasks)
------------------------------------
- MVP surfaces remain WhatsApp + HTTP/CLI; no web dashboard or fancy SaaS.
- LLM only for text → draft JSON; no LLM math.
- Keep deterministic totals/numbering in TS.
- Log/observe all key decisions/errors/retries/limits.
