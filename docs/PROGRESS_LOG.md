AI Factuur-Assistent – Progress Log
===================================

## 2025-12-01 – Night session (HTTP + PDFs + drafts)

Completed today
- Domain & totals: deterministic VAT/totals, invoice numbering helper in place.
- LLM drafts: Zod draft schemas + DraftService with error types (json_error, validation_error, llm_error).
- PDFs: shared pdfmake helpers with robust vfs/fonts fallback; working quote & invoice generators returning buffers.
- HTTP layer: Express app with POST /api/settings, /api/quote/draft, /api/quote/confirm, /api/invoice/draft, /api/invoice/confirm; alias routes /quote/draft, /quote/pdf, /invoice/draft, /invoice/pdf; confirm returns base64 PDF.
- Tests: HTTP flows via node-mocks-http (no sockets); settings → draft → confirm(+PDF) for quote/invoice; error cases for invalid LLM output (json_error) and missing_settings.

Important design decisions
- In-memory store (src/storage/memory.ts) holds CompanySettings and invoice numbering for now.
- PDF generation returns Uint8Array buffers; HTTP layer base64-encodes in responses.
- Draft errors map to HTTP: llm_error → 502; json_error/validation_error → 400.
- Confirm endpoints require settings; missing settings → 400 with { error: "missing_settings" }.
- HTTP tests avoid binding ports by using app.handle with node-mocks-http.

Open follow-ups (short term)
- Replace in-memory storage with SQLite/DAO layer as planned for P1-T08.
- Add CLI utility (P1-T10) to drive the pipeline from terminal input.
- Add logging/error middleware (P1-T12).
- Add disclaimers in README and PDFs (P1-T13).
- Tighten coverage/CI (P1-T14).
