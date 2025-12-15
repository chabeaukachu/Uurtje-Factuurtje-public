AI Factuur-Assistent – Backlog
==============================

Source of truth for phases, epics, and task-level backlog. Phase 1 is the active MVP scope. See `AGENTS.md` for guardrails and `docs/PLAN.md` for modes/phases overview.

Phase Overview
--------------
- Phase 1: MVP – AI Factuur-Assistent Core (current)
- Phase 2: Enhanced Product – WhatsApp-first UX & polish (future)
- Phase 3+: Advanced Features – Archiving, integrations, advanced fiscal logic (future)
- Progress (Phase 1): Core engine is in place (domain + LLM drafts + PDFs + HTTP + SQLite + CLI + logging + disclaimers). All P1 tasks (P1-T01…P1-T14) are Done; Phase 2+ will cover runtime LLM client and richer UIs.

Epics (Phase 1)
---------------
- Domain & Invoice/Quote Logic
- LLM Parsing Pipeline
- PDF Generation
- Storage & Settings
- Interface Layer (HTTP/CLI, WhatsApp milestone)
- Compliance & Legal UX
- Observability & Logging
- Testing

Phase 1 Backlog (MVP)
---------------------

**P1-T01 — Epic: Domain & Invoice/Quote Logic — Project bootstrap (Node/TS)**
- Status: Done. Initialized repo with Node/TS scaffold, tsconfig, lint/format (Prettier/ESLint), test runner (vitest), base folders (`src/`, `tests/`, `scripts/`), Makefile targets (install/lint/test/build/run).
- Inputs: `AGENTS.md`, `docs/PLAN.md`, this backlog.
- Outputs: Project skeleton, configs, Makefile wired.
- Dependencies: none.
- Acceptance: npm scripts/Make targets run (install/lint/test/build), tests pass (even if empty).

**P1-T02 — Epic: Domain & Invoice/Quote Logic — Domain models draft**
- Status: Done. TS interfaces for CompanySettings, Customer, LineItem, Quote, Invoice (incl. VAT rates, totals structures).
- Inputs: Scope docs.
- Outputs: `src/domain/models.ts` (types), unit test scaffold.
- Dependencies: P1-T01.
- Acceptance: Types cover needed fields; tests compile; lint passes.

**P1-T03 — Epic: Domain & Invoice/Quote Logic — Deterministic calculations**
- Status: Done. Pure functions for totals (line, VAT buckets, grand totals), invoice numbering helper, basic validation/status helpers.
- Inputs: Models from P1-T02.
- Outputs: `src/domain/calculations.ts` with tests for VAT/totals/numbering.
- Dependencies: P1-T02.
- Acceptance: Tests cover 0%/21% VAT and rounding; numbering predictable.

**P1-T04 — Epic: LLM Parsing Pipeline — Draft JSON schema**
- Status: Done. JSON schema/interface for quote/invoice draft from LLM (customer, items, dates, VAT hints, language).
- Inputs: Models and scope.
- Outputs: Schema in TS (zod/validator) plus brief docs comment.
- Dependencies: P1-T02.
- Acceptance: Schema validates required/optional fields; tests for validation pass.

**P1-T05 — Epic: LLM Parsing Pipeline — Prompt + parser wrapper**
- Status: Done. Prompt templates and TS wrapper to call LLM (stubbed), validate/clean JSON against schema; graceful error handling.
- Inputs: Schema from P1-T04.
- Outputs: Prompt (md or ts string), `src/llm/service.ts` wrapper; tests mocking LLM output.
- Dependencies: P1-T04.
- Acceptance: Mocked JSON returns validated draft; bad JSON yields errors; tests pass.

**P1-T06 — Epic: PDF Generation — Quote PDF layout**
- Status: Done. pdfmake template for quotes using domain data; simple branding placeholders from CompanySettings; robust vfs/fonts fallback.
- Inputs: Models, calculations.
- Outputs: `src/pdf/quote.ts`; unit/snapshot test generating buffer; sample fixture.
- Dependencies: P1-T03.
- Acceptance: PDF buffer generates without error; snapshot/size sanity test passes.

**P1-T07 — Epic: PDF Generation — Invoice PDF layout**
- Status: Done. Invoice template with invoice number, due date, VAT totals; reuse shared styles.
- Inputs: Models, calculations.
- Outputs: `src/pdf/invoice.ts`; tests analogous to quotes.
- Dependencies: P1-T03, P1-T06.
- Acceptance: PDF buffer generation works; tests pass.

**P1-T08 — Epic: Storage & Settings — Persistence layer**
- Status: Done. SQLite store (`createSqliteStore`) with CompanySettings persistence and invoice numbering; in-memory store remains available via factory.
- Description: SQLite setup for company_settings and recent quotes/invoices; DAO functions for CRUD; factory selects SQLite when `UF_DB_PATH` is set, otherwise in-memory.
- Inputs: Models.
- Outputs: `src/storage/sqlite.ts`, `src/storage/memory.ts`, `src/storage/index.ts`, tests under `tests/storage/`.
- Dependencies: P1-T01, P1-T02.
- Acceptance: DB init works; CRUD for settings/history; invoice sequencing per year; tests with temp DB.

**P1-T09 — Epic: Interface Layer — HTTP API (minimal)**
- Status: Done. Express app (`src/http/app.ts`) with POST /api/settings, /api/quote/draft, /api/quote/confirm, /api/invoice/draft, /api/invoice/confirm plus alias routes /quote/draft, /quote/pdf, /invoice/draft, /invoice/pdf; server entrypoint `src/server/index.ts`; tests in `tests/http/p1-t08-api.test.ts` using node-mocks-http.
- Inputs: Previous modules.
- Outputs: `src/server/index.ts`; handlers; config for port; integration test with mocked LLM.
- Dependencies: P1-T03, P1-T05, P1-T06, P1-T07, P1-T08.
- Acceptance: Integration test runs full flow; lint/tests pass. API responses support a “draft + confirm” pattern so frontends (CLI/WhatsApp/web) can show previews before final PDF generation.

**P1-T10 — Epic: Interface Layer — CLI utility**
- Status: Done. CLI commands (`scripts/cli.ts`) for settings/quote/invoice using JSON input, SQLite via `UF_DB_PATH` or in-memory, writing PDFs to ./out.
- Inputs: Previous modules.
- Outputs: `scripts/cli.ts`; README CLI section; tests under `tests/cli/cli.test.ts`.
- Dependencies: P1-T09.
- Acceptance: CLI produces PDF with mocked LLM; doc shows usage.

**P1-T11 — Epic: Interface Layer — WhatsApp milestone (basic)**
- Status: Done (stub). WhatsApp Cloud API stub with config placeholders; stub intent parser and handler; no live secrets/calls. Reference `docs/UX_FLOW.md` for conversation flow. Placeholders/comments for commands like “instellingen”, “offerte”, “factuur”. Preview + confirmation principle documented.
- Inputs: Server structure; UX flow doc.
- Outputs: `src/interface/whatsapp.ts` (stub intent/handler), tests under `tests/interface/whatsapp.test.ts`, README section, `.env.example` updates; links to `docs/UX_FLOW.md`.
- Dependencies: P1-T09.
- Acceptance: Stub compiles; docs explain wiring; no live calls.

**P1-T12 — Epic: Observability & Logging — Logging/error handling**
- Status: Done. Central error handler; minimal structured logging (request id, route, status); config-driven log level (integrated with Express app).
- Inputs: Server code.
- Outputs: `src/server/middleware/logging.ts`, `src/server/logger.ts`, applied to API; tests under `tests/server/`.
- Dependencies: P1-T09.
- Acceptance: Errors return sane JSON; logs include route/status; tests for handler behavior.

**P1-T13 — Epic: Compliance & Legal UX — Disclaimers/basic copy**
- Status: Done. Disclaimers added to README and PDF footers (quote/invoice) about user responsibility, non-archiving, and scope limits.
- Inputs: Scope rules.
- Outputs: README updates; PDF footer note in templates.
- Dependencies: P1-T06, P1-T07.
- Acceptance: Disclaimers visible in docs and PDFs; matches constraints.

**P1-T14 — Epic: Testing — Unit & integration coverage**
- Status: Done. Added extra tests (CLI happy path, SQLite multi-year sequencing, HTTP error handler, WhatsApp replies, PDF footer disclaimer checks) and coverage script + CI workflow.
- Inputs: All modules.
- Outputs: Tests under `tests/`; coverage script `npm run test:coverage`; CI workflow `.github/workflows/ci.yml`; README CI note.
- Dependencies: Prior tasks per area.
- Acceptance: `make test` green; coverage touches core logic.

Note: Phase 2 backlog is documented in `docs/PHASE2_BACKLOG.md`. Phase 1 content remains as reference; Phase 2+ work must respect the scope boundaries (no full bookkeeping, no legal archive, no cross-border VAT/Peppol/UBL).

Mini-Milestones (Recommended Order)
-----------------------------------
- M1 – Foundations & Domain: P1-T01, P1-T02, P1-T03
- M2 – LLM Draft Pipeline: P1-T04, P1-T05
- M3 – PDF Basics: P1-T06, P1-T07
- M4 – Storage Layer: P1-T08
- M5 – API Endpoints: P1-T09
- M6 – CLI & WhatsApp Stub: P1-T10, P1-T11
- M7 – Logging, Disclaimers, Tests: P1-T12, P1-T13, P1-T14
