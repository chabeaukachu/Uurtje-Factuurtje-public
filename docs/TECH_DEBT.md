AI Factuur-Assistent – Tech Debt
================================

Potential Future Refactor: Money as Integer Cents
-------------------------------------------------
- Today: `Money = number` in EUR with `roundMoney` (commercial rounding to 2 decimals).
- Future option: store money as integer cents or use a decimal library (e.g., decimal.js, Dinero.js) for more robust accounting and to avoid floating-point edge cases.
- Not required for MVP; revisit if this becomes a paid SaaS or processes larger volumes.

Planned UX Enhancement (LLM draft pipeline)
-------------------------------------------
- Consider adding a `confidence` field (`"low" | "medium" | "high"`) in the draft schema to guide when the UI should request extra confirmations from the user.
