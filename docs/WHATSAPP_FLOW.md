AI Factuur-Assistent – WhatsApp Flow (NL)
==========================================

Purpose
-------
- Allow natural Dutch input (inline or multi-line) to start quotes/factures.
- Be forgiving: detect “offerte”/“factuur” anywhere, accept headings like “Klant:” and “Items:”.
- Always offer a next step and avoid loops.

Current states (conceptual, implemented)
----------------------------------------
- idle → greeting/menu
- select_document_type (optional if ambiguous)
- collect_details (form-like; accumulates text and calls LLM)
- draft_preview → confirm_or_edit
- done (after PDF; offers new offerte/factuur/stop)
- error (transient; returns to idle/help)

State diagram (text)
--------------------
- idle → (quote/invoice intent) → collect_details
- idle → (ambiguous/help/unknown) → select_document_type → collect_details
- collect_details → (required missing) stay collect_details (prompt missing)
- collect_details → (all required) → draft_preview → confirm_or_edit
- confirm_or_edit:
  - bevestigen → done (PDF link) → idle/new flow
  - annuleer → idle
  - extra info → collect_details
- time-based or explicit reset → idle
- duplicate message id → ignored

Intent detection
----------------
- Rule-based keywords catch “offerte/prijsopgave” and “factuur/rekening/nota/factuurtje” anywhere in the text.
- Help/menu triggers on greetings/help words.
- Ambiguous (both) → ask clarification once.

LLM prompt highlights
---------------------
- Accepts free-form, multi-line Dutch; headings like “Klant:”, “Items:” are allowed.
- Converts “€85,00” → 85; “8 uur x €50” → quantity=8, unitPriceExcl=50; VAT only 0/9/21.
- Always return valid JSON per schema; fill missingFields/clarificationQuestions instead of failing.

Friendly UX patterns
--------------------
- Previews include totals and missing fields/confidence; end with confirm/adjust/cancel options.
- On parse/validation errors: ask for a concise resend (intent + klantnaam + items “x prijs ex btw”).
- After PDF creation: offer next actions (new quote/invoice/stop).
- Help message lists command + natural-language examples.
- Resets: explicit (“reset/opnieuw/nieuw gesprek”) or after long inactivity (>45 min) return to idle with greeting.
- Duplicate message ids are ignored (idempotent intake).

Test/scenario matrix
--------------------
- “hoi” → greeting + offerte/factuur menu; next state: select_document_type.
- “offerte voor … [volledige details]” → collect_details → direct draft_preview → bevestigen → PDF link → done menu.
- “factuur maken” (geen items) → collect_details + missing prompt → volgende bericht met items → draft_preview → bevestigen.
- Multi-turn refinement (adres/e-mail/datum): small messages update the draft; preview after required fields filled.
- Timeout (LLM) → timeout-specifieke tekst; state blijft bruikbaar (collect_details/confirm_or_edit).
- WhatsApp token expiry (401/190) → structured log event `whatsapp_access_token_expired` + vriendelijke config-issue melding.
- Duplicate message id → tweede bericht wordt genegeerd (duplicate=true response).

Sample inputs (expected intent/state)
-------------------------------------
- “ik wil graag een offerte met deze gegevens… Klant: Jansen BV … Items: Ontwerp 8u x €85 21%” → intent quote, state pending_quote, concept preview + confirm options.
- “kun je een factuur maken voor Jansen BV, schilderwerk 8u à 60 ex btw 21%” → intent invoice, state pending_invoice, concept preview + confirm options.
- “hoi” → help/menu message, state idle.
