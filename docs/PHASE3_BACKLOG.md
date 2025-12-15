Phase 3 Backlog — UX, Ops & Safety
===================================

Overview
--------
Phase 3 builds on the stable Phase 2 base (LLM wiring, tenants/migrations/retention, branding/preview, ops/CI/privacy). The focus is on UX polish, observability, validation quality, and safety nets. This phase does NOT turn the project into a full bookkeeping or accounting suite.

Phase 3 guardrails (out of scope)
---------------------------------
- No payment processing integration.
- No full double-entry bookkeeping or ledgers.
- No full user management or complex multi-tenant auth.
- No legal archiving or compliance guarantees beyond existing docs (OPS + README).

Epics & Tasks
-------------

E3.1 – Web Preview & Light UI
- Goal: Make HTML previews pleasant and optionally collect input via a minimal web form, while staying SSR-only and lightweight.
- Primary risks/constraints: Keep SSR/simple CSS; no SPA or heavy frontend build pipeline.
- Tasks:
  - **P3-T01** Harden HTML preview  
    - Status: Todo  
    - Description: Improve the Phase 2 HTML preview with better layout (readable spacing/typography), responsive/mobile-friendly CSS, and optional pagination or sectioning for long documents.  
    - Acceptance: Flag on → preview renders supplier/customer/items/totals with improved styling; mobile viewport shows readable layout; long item lists remain navigable; flag off → behavior unchanged.  
    - Dependencies: Phase 2 preview route.  
    - Notes: SSR only, inline styles OK; no JS bundle.
  - **P3-T02** Lightweight web form (feature-flag)  
    - Status: Todo  
    - Description: Add a simple HTML form (feature-flagged) to trigger draft/confirm flows via existing HTTP endpoints; show preview link/results without introducing SPA logic.  
    - Acceptance: Flag on → form page accessible; submit creates draft and shows preview/confirm call-to-actions; flag off → unchanged.  
    - Dependencies: Phase 2 HTTP draft/confirm; P3-T01 optional for UI reuse.  
    - Notes: Reuse existing API key middleware when configured.
  - **P3-T03** Downloadable PDF link from preview  
    - Status: Todo  
    - Description: Add a PDF download link/button on the HTML preview page that points to existing PDF resources; keep generation logic unchanged.  
    - Acceptance: When preview is enabled and a document exists, the page shows a working PDF link; if not found, returns 404; flag off → unchanged.  
    - Dependencies: P3-T01 (preview polish) or Phase 2 preview route.

E3.2 – WhatsApp UX Upgrades
- Goal: Improve chat usability and control without altering the core flow.
- Primary risks/constraints: Reuse existing rate-limit/logging; keep flows simple; no media/templates.
- Tasks:
  - **P3-T04** Help/menu flow  
    - Status: Todo  
    - Description: Add a simple command/help response listing available intents and recent actions (e.g., “last PDF link”).  
    - Acceptance: Sending a help/menu keyword returns intents and (optionally) last PDF link; respects rate limits; tested.  
    - Dependencies: Existing WhatsApp flow state.
  - **P3-T05** Minor edits before confirm  
    - Status: Todo  
    - Description: Allow small field tweaks (e.g., due date/notes) between preview and confirm via prompts; keep math deterministic.  
    - Acceptance: User can adjust a limited set of fields once per pending draft; preview updates; confirm uses adjusted values; tests cover happy/error paths.  
    - Dependencies: WhatsApp flow pending state; existing totals logic.
  - **P3-T06** Improved rate-limit feedback and optional per-tenant limits  
    - Status: Todo  
    - Description: Enhance rate-limit messaging and allow optional per-tenant overrides (env/config) while keeping defaults unchanged.  
    - Acceptance: Clear rate-limit message returned; optional tenant-specific limits applied when configured; tests cover default and override.  
    - Dependencies: Existing WA rate limiter; tenantId plumbing.

E3.3 – Observability & Ops Hardening
- Goal: Strengthen operational visibility and health without heavy new infra.
- Tasks:
  - **P3-T07** Structured audit log (draft/confirm/send)  
    - Status: Todo  
    - Description: Add an audit log that records key events (draft requested, confirm, send) with requestId, tenantId (if any), and outcome. Simple storage (file or DB) acceptable.  
    - Acceptance: Events are logged with minimal schema; opt-in/flagged; tests validate writes and fields.  
    - Dependencies: Existing logger; tenant plumbing.
  - **P3-T08** Healthcheck endpoint  
    - Status: Todo  
    - Description: Add `/health` (or similar) returning JSON with DB connectivity, LLM config presence, and basic uptime info; 200 when healthy.  
    - Acceptance: Healthy → 200 with probe details; unhealthy dependency → non-200 or error field; tests cover healthy/unhealthy cases.  
    - Dependencies: Storage/LLM factories.
  - **P3-T09** Log shipping hook (docs)  
    - Status: Todo  
    - Description: Provide guidance/config snippet for shipping JSON logs to a sink (e.g., ELK/Loki); keep code changes minimal (e.g., stdout format already JSON).  
    - Acceptance: Doc exists with sample config/command; no runtime behavior change.  
    - Dependencies: None (docs-only unless a small hook is added behind a flag).

E3.4 – Data Quality & Validation
- Goal: Reduce bad inputs and surface clearer feedback.
- Tasks:
  - **P3-T10** Validation warnings (dates/consistency)  
    - Status: Todo  
    - Description: Add warnings for common issues (e.g., due date before invoice date) without blocking flow unless critical.  
    - Acceptance: Warning surfaces in HTTP/preview/WhatsApp when detected; confirm still works; tests cover warning presence.  
    - Dependencies: Existing schemas; preview/WhatsApp output.
  - **P3-T11** Currency/language guards  
    - Status: Todo  
    - Description: Enforce supported currency/language lists early; clear errors on invalid values.  
    - Acceptance: Invalid currency/language rejected with 400/clear message; tests cover valid/invalid.  
    - Dependencies: Existing zod schemas.
  - **P3-T12** Surface validation warnings in PDF/HTML  
    - Status: Todo  
    - Description: Show collected warnings in PDF footer or a small section of HTML preview; defaults unchanged when none.  
    - Acceptance: When warnings exist, PDFs/HTML include them; when none, unchanged; tests cover both.  
    - Dependencies: P3-T10 warnings; P3-T01 HTML polish optional.

E3.5 – Delivery & Safety Nets
- Goal: Add operational safety switches and test robustness.
- Tasks:
  - **P3-T13** Dry-run mode  
    - Status: Todo  
    - Description: Add a mode that prevents persistence and outbound sends (WhatsApp/LLM) while exercising the full code paths; controlled by an env flag.  
    - Acceptance: Flag on → no writes/sends, responses indicate dry-run; flag off → unchanged; tests cover both.  
    - Dependencies: Storage/sender factories.
  - **P3-T14** Config checksum/startup banner  
    - Status: Todo  
    - Description: Emit a startup summary of key flags (preview, metrics, auth, dry-run) and a checksum of critical envs for ops visibility.  
    - Acceptance: On startup, banner logs with flag states; checksum remains stable across runs with same config; tests cover banner content.  
    - Dependencies: Existing logger/env parsing.
  - **P3-T15** Test matrix + coverage ratchet  
    - Status: Todo  
    - Description: Expand CI to another Node version (e.g., 18) and gradually increase coverage thresholds once stable.  
    - Acceptance: CI runs on at least two Node versions; thresholds raised modestly without breaking current suite; docs updated.  
    - Dependencies: Current CI workflow/coverage config.

Suggested Implementation Order
------------------------------
1. E3.3 Observability & Ops Hardening (P3-T07–T09) — ensures visibility before adding new UX.  
2. E3.1 Web Preview & Light UI (P3-T01–T03) — quick usability wins on the existing preview.  
3. E3.2 WhatsApp UX Upgrades (P3-T04–T06) — refine primary channel once ops are solid.  
4. E3.4 Data Quality & Validation (P3-T10–T12) — reduce bad inputs after UX/ops improvements.  
5. E3.5 Delivery & Safety Nets (P3-T13–T15) — add dry-run and test matrix/coverage ratchet last.
