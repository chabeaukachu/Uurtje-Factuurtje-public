AI Factuur-Assistent – UX Flow (Concept)
=======================================

Purpose
-------
Describe the main user journeys for Dutch freelancers (ZZP) interacting via chat-oriented interfaces (CLI/HTTP/WhatsApp stub). This is conceptual guidance for future interface work; no implementation details or live integrations here.

Principles
----------
- Assistant only uses information explicitly shared in the conversation; it never reads other chats automatically.
- Every flow has a preview + confirmation step before generating a final PDF.
- The assistant offers simple templates to make copy/paste from existing client chats easy.

Onboarding (“INSTELLINGEN”)
---------------------------
1) User starts a chat with the assistant.
2) Bot proposes an “INSTELLINGEN” flow to capture CompanySettings:
   - Bedrijfsnaam
   - Adres (straat, postcode, plaats)
   - KVK-nummer
   - BTW-id
   - IBAN
   - E-mail
   - Telefoon (optioneel)
   - Logo-URL (optioneel)
3) Bot confirms captured settings and reminds user they can update them later.

Nieuwe offerte
--------------
1) User types: “Nieuwe offerte”.
2) Bot explains two ways:
   - Vrije tekst: “Vertel in gewone taal wat er moet komen.”
   - Of plak dit template:
     ```
     Klantnaam: …
     Klant e-mail: …
     Omschrijving werk: …
     Aantal uren: …
     Uurtarief ex btw: …
     Btw-tarief: …
     Extra info op de offerte: …
     ```
3) Bot sends the draft request to backend (conceptual): text → LLM draft → deterministische bedragen → concept Offerte.
4) Bot returns a preview:
   - Klantgegevens
   - Regels (uren x tarief)
   - Btw-percentage
   - Totalen: excl / btw / incl
5) Bot asks: “Klopt dit?”
   - [✅ Ja, klopt] → genereer PDF
   - [✏️ Nee, aanpassen] → vraag wat er moet veranderen en herhaal preview

Offerte → factuur
-----------------
1) User says: “Maak factuur van offerte O-2025-0003” (of vergelijkbaar).
2) Bot hergebruikt de offertegegevens, kent een nieuw factuurnummer toe (nummering helper), en bouwt een concept factuur.
3) Bot toont een preview (klant, regels, btw, totalen, factuurnummer, vervaldatum indien bekend).
4) Bot vraagt bevestiging:
   - [✅ Ja, klopt] → genereer PDF
   - [✏️ Nee, aanpassen] → vraag wat er moet veranderen en herhaal preview

Constraints & Reminders
-----------------------
- Assistant leest nooit automatisch andere WhatsApp-gesprekken; gebruiker moet info zelf sturen of plakken.
- Elke flow bevat een preview + bevestiging voor de PDF.
- Templates zijn hulpmiddelen; vrije tekst blijft toegestaan.
