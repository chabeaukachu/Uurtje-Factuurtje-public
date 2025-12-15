AI Factuur-Assistent – Plan & Working Model
===========================================

Purpose
-------
Single place to recall MVP scope, collaboration modes, phases/epics, and the recommended implementation order. No production code here; see `docs/BACKLOG.md` for task-level details.

MVP Scope Recap
---------------
- NL free text → draft JSON for quote/invoice via LLM prompt + validation.
- Deterministic TS logic calculates VAT/totals and invoice numbering; no arithmetic in the model.
- Basic Dutch quote/invoice fields: supplier (name, address, KVK, BTW-id, IBAN), customer, lines (qty, unit price ex btw, VAT rate), dates, totals.
- PDF generation for quotes and invoices with simple branding from company settings.
- Light persistence (company settings, optional recent quotes/invoices) in SQLite/Postgres. Not a legal archive.
- Interfaces start as HTTP API and/or CLI. WhatsApp Cloud API is a milestone within Phase 1, not required for first cut.
- Explicitly excluded: Supabase-specific/RLS, 7–10 year archiving, full bookkeeping, OCR/Vision, cross-border VAT/Peppol/UBL.

Dev-Team Working Modes
----------------------
- Planner: Clarify request, share Thoughts/Exec Summary + Plan; no code.
- Implementer: Write code/docs/tests for explicitly requested tasks only.
- Reviewer: Inspect diffs/code for correctness, clarity, alignment with scope; report findings.
- Tester: Propose/execute tests; highlight edge cases; can show skeletons when asked.

How to use the modes
--------------------
- “PLAN ONLY for X” → Planner mode; returns thoughts + numbered plan, no code.
- “IMPLEMENT P1-T0X” → Implementer mode; only those tasks are executed.
- “REVIEW this diff/file” → Reviewer mode; you get findings/comments.
- “TESTS ONLY for module Y” → Tester mode; proposes or runs tests if permitted.

Phases & Epics
--------------
- Phase 1: MVP – AI Factuur-Assistent Core
  - Epics: Domain & Invoice/Quote Logic; LLM Parsing Pipeline; PDF Generation; Storage & Settings; Interface Layer (HTTP/CLI, WhatsApp milestone); Compliance & Legal UX; Observability & Logging.
- Phase 2: Enhanced Product – WhatsApp-first UX & polish
  - Epics: WhatsApp UX; Styling/Theming; Validation & UX polish; Auth-lite & rate limits; Monitoring/metrics.
- Phase 3+: Advanced Features – Archiving, integrations, advanced fiscal logic
  - Epics: Integrations; Advanced VAT edges (domestic); Optional archive helpers (not legal archive); Performance/scaling; Security hardening.

Recommended Implementation Order (Mini-Milestones)
--------------------------------------------------
- M1 – Foundations & Domain: scaffold, models, VAT/totals/numbering logic.
- M2 – LLM Draft Pipeline: draft schema, validation, prompt + LLM wrapper (mockable).
- M3 – PDF Basics: quote/invoice PDF templates.
- M4 – Storage Layer: SQLite/Postgres setup with settings/history.
- M5 – API Endpoints: minimal HTTP routes wiring the full flow with mocked LLM.
- M6 – CLI & WhatsApp Stub: CLI runner; WhatsApp Cloud API stub/docs.
- M7 – Logging, Disclaimers, Tests: structured logging/error handling, compliance notes, test coverage.

Pointers
--------
- Backlog with task IDs and acceptance criteria: `docs/BACKLOG.md`.
- Constraints and guardrails: `AGENTS.md`.
