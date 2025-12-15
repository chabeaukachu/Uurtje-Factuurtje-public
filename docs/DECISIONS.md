AI Factuur-Assistent – Decisions
================================

Money & Rounding
----------------
- Money is stored and processed as `number` in EUR.
- All monetary operations use `roundMoney(value) = Math.round(value * 100) / 100`.
- Rounding is standard commercial rounding to 2 decimals (no bankers rounding).
- Supported VAT rates: 0%, 9%, 21%.
- This approach is acceptable for the small MVP but not “bank-grade” accounting.

VAT Logic (MVP)
---------------
- `VATRate` is the union `0 | 9 | 21`.
- VAT is always computed from the **rounded line base** (`quantity * unitPriceExcl`, then rounded) and then rounded to 2 decimals.
- More complex domestic or edge-case VAT scenarios are explicitly out of scope for Phase 1.

Disclaimers (Phase 1)
---------------------
- The tool is not a full bookkeeping system and does not implement 7-year archiving.
- No legal or tax advice is provided; users must validate data and comply with applicable laws.
- PDFs include a footer reminding senders they remain responsible for accuracy and archiving.
- Phase 2 scope and tasks are tracked in `docs/PHASE2_BACKLOG.md` and must respect these guardrails.
