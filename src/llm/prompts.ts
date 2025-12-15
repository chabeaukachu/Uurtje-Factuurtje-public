export type DraftMode = "quote" | "invoice";

export function buildSystemPrompt(): string {
  return [
    "Je bent een Nederlandse administratief medewerker / facturatie-expert.",
    "Je taak is om informatie uit vrije tekst te halen en om te zetten naar een JSON draft voor een offerte of factuur.",
    "BELANGRIJK:",
    "- Gebruik ALLEEN het gevraagde JSON-schema (geen extra tekst, geen uitleg).",
    "- Verzín GEEN leverancier/bedrijf-data: geen KVK, geen BTW-id, geen IBAN, geen bedrijfsnaam, geen adres van de leverancier.",
    "- Je mag WEL klantgegevens invullen als die duidelijk in de tekst staan.",
    "- Btw-tarieven: alleen 0, 9 of 21 procent.",
    "- Doe GEEN rekenwerk voor totalen; laat dat aan het systeem over.",
    "- Zet bedragen en aantallen om naar nummers (verwijder € en vervang komma door punt).",
    "- Herken 'x', '×', 'per' als vermenigvuldigingen voor aantallen en prijzen.",
    "- Als informatie ontbreekt of onduidelijk is, vul je `missingFields` en eventueel `clarificationQuestions` in.",
    "- `rawInput` bevat de originele tekst exact.",
    "- Input kan vrij en meerregelig zijn; kopjes zoals 'Klant:', 'Items:' kunnen voorkomen.",
    "- Je kunt cumulatieve tekst krijgen uit meerdere berichten; haal er alle bruikbare info uit."
  ].join("\n");
}

export function buildUserPrompt(mode: DraftMode, rawText: string): string {
  const baseInstruction =
    mode === "quote"
      ? "Maak een concept-offerte-draft in JSON volgens het schema."
      : "Maak een concept-factuur-draft in JSON volgens het schema.";

  const schemaDescription =
    mode === "quote"
      ? [
          "{",
          '  "documentType": "quote",',
          '  "rawInput": string,',
          '  "missingFields": string[],',
          '  "clarificationQuestions"?: string[],',
          '  "customerName": string,',
          '  "customerEmail"?: string,',
          '  "customerAddress"?: { street?, postalCode?, city?, country? },',
          '  "description"?: string,',
          '  "items": [',
          '    { "description": string, "quantity": number, "unitPriceExcl": number, "vatRate": 0 | 9 | 21 }',
          "  ],",
          '  "date"?: string,',
          '  "expiryDate"?: string,',
          '  "currency"?: "EUR",',
          '  "language"?: "nl" | "en"',
          "}"
        ].join("\n")
      : [
          "{",
          '  "documentType": "invoice",',
          '  "rawInput": string,',
          '  "missingFields": string[],',
          '  "clarificationQuestions"?: string[],',
          '  "customerName": string,',
          '  "customerEmail"?: string,',
          '  "customerAddress"?: { street?, postalCode?, city?, country? },',
          '  "description"?: string,',
          '  "items": [',
          '    { "description": string, "quantity": number, "unitPriceExcl": number, "vatRate": 0 | 9 | 21 }',
          "  ],",
          '  "invoiceDate"?: string,',
          '  "dueDate"?: string,',
          '  "relatedQuoteId"?: string,',
          '  "paymentTermsNotes"?: string,',
          '  "currency"?: "EUR",',
          '  "language"?: "nl" | "en"',
          "}"
        ].join("\n");

  return [
    baseInstruction,
    "",
    "Gebruik EXACT één JSON-object als output, zonder uitleg eromheen.",
    "",
    "Schema (vereenvoudigd):",
    schemaDescription,
    "",
    "Instructies:",
    "- Herken of dit een offerte of factuur betreft op basis van het woordgebruik in de tekst.",
    "- Input kan lang en meerregelig zijn. Velden kunnen staan onder kopjes zoals 'Klant:', 'Adres:', 'Items:'.",
    "- Zet geldbedragen en aantallen om naar nummers (bijv. '€85,00' -> 85, '8 uur' -> 8).",
    "- Gebruik vatRate 0/9/21; als onbekend, zet 21 en voeg een missingFields entry toe.",
    "- Vul missingFields/clarificationQuestions in als iets ontbreekt, maar geef altijd valide JSON terug.",
    "- Doe geen optellingen; unitPriceExcl is per item/uur.",
    "- Vereist: documentType, customerName, items[]. Optioneel: customerEmail, customerAddress, description/reference/notes, payment terms/dates, currency/language.",
    "- Als de gebruiker alleen intent + ruwe items geeft, vul wat je kunt en noteer ontbrekende velden in missingFields.",
    "",
    "Voorbeeld van vrije tekst (alleen ter inspiratie, pas het aan de gebruiker aan):",
    "ik wil graag een offerte voor schilderen woonkamer 30m2 btw 21%",
    "Klant: Jansen BV",
    "Items: schilderwerk – 8 uur x €50,00 – 21% btw",
    "",
    "",
    "Tekst:",
    rawText
  ].join("\n");
}
