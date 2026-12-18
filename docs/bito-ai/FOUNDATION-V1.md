# Bito AI — V1 technische basis (2026-12-18)

## Doel

Eén interne AI-assistent voor Bito CRM Web en native iOS die dezelfde server-side
dienst gebruikt. In V1 ondersteunt deze uitsluitend handmatig gevraagde
conceptberichten, samenvattingen en commerciële analyses van expliciet ingevoerde
tekst. De assistent verstuurt niets, leest niet zelfstandig uit CRM-tabellen en
wijzigt geen records. De gebruiker beoordeelt iedere uitkomst.

## Architectuur en bestaande onderdelen

- Web: Vite/React, bestaande Supabase Auth met interne admin-/medewerkerrollen.
- iOS: bestaande native session/authority- en commandarchitectuur; geen wijziging in
  deze tranche.
- Off-Market Radar heeft een eigen providerlaag, configuratie, budgetstatus en
  registraties. Deze blijven onaangeroerd; de kern van Bito AI is apart.
- Er bestaat een gegenereerde Lovable MCP met vier read-only tools (objecten,
  relaties, deals en taken). De bronauthenticatie is op de historische projectref
  gericht. Voor een hergebruik moet de actuele productieprojectref, issuer,
  audience, rollen/RLS en externe bereikbaarheid afzonderlijk worden bewezen.
  Dit is geen bewijs dat deze MCP live op het actuele CRM werkt.
- Bito Connect is een externe omgeving en krijgt geen toegang tot Bito AI V1.

```text
Web CRM --- bestaande admin-auth -------+
Native iOS - bestaande session authority +-- Bito AI server (nog te verbinden)
                                               | 1. autorisatie
                                               | 2. atomaire reservering / audit
                                               | 3. OpenAI Responses (handmatig)
                                               | 4. verwerking werkelijk gebruik
                                               +--> concept ter beoordeling
```

## Wat deze broncodetranche levert

- Onafhankelijke server-side orkestratie in `supabase/functions/_shared/bito-ai/service.mjs`.
- OpenAI Responses adapter in `openai.mjs` (vast HTTPS-endpoint, store=false,
  geen tools, geen fallback/retry, begrensde uitvoer, geen providerfoutdetails).
- Requestcontract: uitsluitend requestId (UUID), mode (concept/samenvatting/analyse), text
  (begrensd in UTF-8 bytes). Model, actor, tarieven en bevoegdheden zijn niet
  door de client instelbaar.
- Autorisatie via een nog aan te sluiten server-side verificatie van sessie en
  CRM-adminrol; nooit een clientclaim.
- Budgetbedragen als gehele USD-micros; naar boven afronden. Geen aanvraag zonder
  geverifieerde prijsconfiguratie en vooraf gecommitteerde reservering.
- Conservatieve reservering op basis van een aantoonbare volledige model-input-
  bovengrens en maximale uitvoer. Een schatting op basis van tekstlengte is niet
  genoeg. Behandelt cached input conservatief als regulier tarief; geen extra
  tools of premium service tier toegestaan. Tariefactualiteit en exacte
  modelversie moeten bij live configuratie worden bewezen.
- Bij onzekere uitkomst blijft de reservering staan; accounting-fouten leiden
  niet tot een succesvolle response aan de client.
- 15 lokale Node-tests voor de contracten en het transport. Test doubles zitten
  alleen in tests; er wordt geen testdata in CRM geschreven.

## Kosten, privacy, veiligheidsgrenzen

Er is nog geen budget geautoriseerd en geen API-key ingesteld in deze tranche.
Beoogd streefbudget EUR 15/maand, plafond EUR 25/maand (voorstel, niet actief).
De API rekent in USD: een expliciete conservatieve omrekening/btw-buffer is
nodig voordat een EUR-plafond als zodanig kan worden beloofd. Handmatige
activiteiten zijn het uitgangspunt; geen schema, cron, providerfallback of bulkverwerking.

De OpenAI adapter houdt geen conversatiestatus bij en stelt store=false in.
Dit beperkt opgeslagen application state; het is geen garantie van nul
retentie. Vóór activering: privacybeoordeling, noodzakelijkheid van gegevens,
verwerkersvoorwaarden/retentie passend bij off-market dossiers. Geen geheimen
in repository, browser of native app. Geen prompt-/antwoordinhoud in budgetlog.

De reserveringsinterface is een contract, geen werkende productie-adapter.
De echte database moet budget, uniek request-id, concurrentie, mislukte
reconciliatie en gedeelde providerkosten atomair afdwingen. Voor de eerste
live call moet tevens onafhankelijk worden vastgesteld dat de geconfigureerde
inputgrens en tarieven een echte bovengrens vormen. Geen claim dat een
technisch budgetplafond al in productie actief is.

## Acceptatie en volgende implementatietranches

0. Huidige basis: lokale contracttests groen; geïsoleerde bronbranch,
   geen productiedeployment of databaserights.
1. Geïsoleerde budgetledger (SQL + transactieproeven): Amsterdamse dag-/maandgrenzen,
   atomair reserveren tegen gelijktijdige verzoeken, unieke request-ID,
   charge/reconcile, opschorting bij onzekere usage, inspecteerbare totalen.
   Bevestig eerst de juiste Supabase-omgeving; geen schemawijziging op productie.
2. Werkende serverroute: bestaande intern-admin-autorisatie, expliciete
   serverconfig, budgetledger, API-provider, foutafhandeling en integratieproeven
   zonder echte providerkosten; uitgeschakeld tot expliciete activatie.
3. Interne webmodule: Bito AI zichtbaar met vraagveld, modes, output, budgetinfo,
   beoordeling. Geen automatisch inlezen van vertrouwelijk dossier.
4. Afzonderlijke native iOS-integratie op basis van dezelfde servercontracten
   na afstemming met actieve full-parity-branch. Geen API-secret in de app.
5. Eerste gecontroleerde handmatige live-opdracht na goedkeuring van provider,
   budget, privacy en doelomgeving; verifieer gebruik/boekingsreadback.
6. Uitbreiding naar expliciet geselecteerde dossiercontext, matching,
   voorstellen voor wijzigingen en spraak. Schrijfacties uitsluitend via
   bestaande domain commands met validatie, bevestiging, audit en idempotentie.
7. Documentverwerking, proactieve signalering en ChatGPT MCP-writekoppeling
   krijgen afzonderlijke rechten, kostenlimieten en acceptatie.

## Verificatie

Uitvoeren vanuit de repository-root, Node 24:

```sh
node --test tests/bito-ai/foundation.test.mjs
```

Geen integratie met echte database of provider, geen productiebewijs en geen
volledige web- of iOS-build in deze tranche.
