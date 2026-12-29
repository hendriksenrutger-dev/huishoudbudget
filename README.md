# Huishoudbudget

App voor een maandbudget: wat komt er binnen, wat gaat er vast en flexibel uit en wat is nog niet bestemd.

- Gegevens staan alleen op het toestel zelf. Er is geen server, login of analytics.
- **Deze repo is openbaar.** Zet er nooit echte bedragen, namen of back-ups in, ook niet in tests of schermafbeeldingen.
- Geen framework en geen buildstap: alles staat in `index.html`.

## Importformaat

Bedragen in euro's, met een punt en hoogstens twee decimalen. Types: `inkomen`, `vast`, `flexibel`, elk hoogstens één keer. Een type dat ontbreekt, wordt een lege kaart.

```json
{"versie":1,"secties":[{"type":"inkomen","groepen":[{"naam":"Voorbeeld","posten":[{"naam":"Voorbeeldpost","bedrag":100.50}]}]}]}
```

## Nieuwe versie

Verhoog `VERSIE` in `index.html`. Daaraan ziet een app die nog openstaat dat er iets nieuws is. De cachenaam in `sw.js` hoeft daarvoor niet te veranderen.

De opslag en caches gebruiken de prefix `huishoudbudget-`. Verwijder nooit iets zonder die prefix: andere apps delen hetzelfde adres.

## Testen

Met Node en Playwright: `node tests/test.js`
