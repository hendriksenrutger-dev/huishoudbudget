# Huishoudbudget

App die uit je ING-bestanden laat zien wat er per maand binnenkomt, waar het geld heen gaat en wat er overblijft.

- Gegevens staan alleen op het toestel zelf. Er is geen server, login of analytics.
- **Deze repo is openbaar.** Zet er nooit echte bedragen, namen, back-ups of CSV-bestanden in, ook niet in tests of schermafbeeldingen.
- Geen framework en geen buildstap: alles staat in `index.html`.

## Importformaat

Bedragen in euro's, met een punt en hoogstens twee decimalen. Types: `inkomen`, `vast`, `flexibel`, elk hoogstens één keer. Een type dat ontbreekt, blijft leeg. De bedragen komen uit de vroegere begroting: ze staan niet meer op het scherm, maar blijven bewaard, gaan mee in de back-up en helpen bij het herkennen van namen.

```json
{"versie":1,"secties":[{"type":"inkomen","groepen":[{"naam":"Voorbeeld","posten":[{"naam":"Voorbeeldpost","bedrag":100.50}]}]}]}
```

## ING-import

De app leest een CSV met af- en bijschrijvingen van Mijn ING, volledig op het toestel. Kolommen worden op naam herkend; `Datum`, `Naam / Omschrijving`, `Af Bij`, `Bedrag (EUR)` en `Mededelingen` zijn verplicht.

- Bewaard worden: datum, bedrag, naam van de tegenpartij, koppeling en controlecodes. Rekeningnummers en mededelingen worden niet bewaard. Van een tegenrekening blijft een korte code over, om overboekingen tussen eigen rekeningen te herkennen, in welke volgorde je ook importeert.
- Een back-up met transacties heeft naast `secties` een onderdeel `ing`.
- Eenmalige uitgaven tellen niet mee in het gemiddelde, wel in hun eigen maand. De app stelt betalingen vanaf € 250 voor die maar één keer voorkomen; jij beslist.
- Een maand telt mee in gemiddelden als elke gebruikte rekening alle dagen van die maand dekt. De nieuwste maand telt al mee als elke rekening tot minstens de 20e loopt, of als je dat zelf kiest.

- Betalingen met huur of hypotheek in de omschrijving staan los van andere betalingen aan dezelfde naam. Omdat omschrijvingen niet worden bewaard, gebeurt dat bij oudere transacties pas als je hetzelfde bestand opnieuw importeert.
- Nakijken toont eerst alles wat de app herkent en stelt daarna één vraag per naam, grootste bedrag eerst. Elke stap is terug te draaien zolang het venster in gebruik is.
- De app stelt bij onbekende namen een post voor, op basis van je postnamen, eerdere keuzes, een vaste lijst bekende bedrijven (`SOORTEN` in `index.html`) en bedragen die op het bedrag van een post lijken. Niets wordt gekoppeld zonder dat je het goedkeurt. Ontbreekt er een post voor een bekende soort, dan kan de app die maken.

## Creditcard en spaargeld

- Bij Uitgaven kies je zelf welke posten je ziet, met een eigen totaal. Die keuze staat alleen op het toestel; Over en Sparen blijven over alle uitgaven gaan.
- Het overzicht toont inkomen min uitgaven. Sparen is geen uitgave en staat apart.
- Een post mag een `jaarbedrag` hebben; het bedrag per maand is dat gedeeld door twaalf. Spaardoelen staan in `"spaardoelen":[{"naam":"Voorbeeld","jaarbedrag":1200}]` en tellen niet mee bij de uitgaven.
- Een creditcardaflossing is een verrekening: je verdeelt hem óf je voert losse aankopen in, nooit allebei. Het onverdeelde deel telt mee bij de uitgaven.
- Een opname van de spaarrekening is geen inkomen. Per spaardoel en jaar komt alleen het deel boven de gekoppelde opnames bij de uitgaven terecht.

## Nieuwe versie

Verhoog `VERSIE` in `index.html`. Daaraan ziet een app die nog openstaat dat er iets nieuws is. De cachenaam in `sw.js` hoeft daarvoor niet te veranderen.

De opslag en caches gebruiken de prefix `huishoudbudget-`. Verwijder nooit iets zonder die prefix: andere apps delen hetzelfde adres.

## Testen

Met Node en Playwright: `node tests/test.js`, `node tests/test-ing.js`, `node tests/test-creditcard.js` en `node tests/test-voorstellen.js`. De CSV's in de test zijn verzonnen en bestaan alleen in het geheugen.
