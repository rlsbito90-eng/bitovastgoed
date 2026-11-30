# Bito Connect — verificatie- en stagingcheckpoint

## Gecontroleerde ontwikkelstand

- Commit: `77e449631799cbaf12ddff1ded60971d200dc5cf` (correctie PostgreSQL-tekstconcatenatie in de synthetische verkopersmandaatflow).
- PR #656 is draft, niet gemerged.
- Portal database verify: run 46349755495, job synthetic-database geslaagd.
- Verify: run 46349755627, job portal-database geslaagd; algemene verify-job was bij vastlegging nog actief.
- CRM kandidaten UX releasecontrole: run 46349755610 geslaagd.
- De aparte CRM-prioriteit/ondernemingencontrole is overgeslagen; geen claim dat deze op deze commit is uitgevoerd.
- Geen productie-uitrol, echte contractactivering, externe uitnodiging of operationele databasewijziging.

Bronnen:
- https://github.com/rlsbito90-eng/bitovastgoed/actions/runs/46349755495
- https://github.com/rlsbito90-eng/bitovastgoed/actions/runs/46349755627
- https://github.com/rlsbito90-eng/bitovastgoed/actions/runs/46349755610

## Wat de synthetische controle bewijst

De volledige disposable database-run, inclusief digitale verkopersuitnodigingen, is doorlopen. De testketen bevat mandaatregistratie, looptijd en intrekking, onafhankelijke voorwaardenversies, officiële documentvrijgave vanaf versie 1, expliciete activering, gescheiden akkoordbewijzen, NDA-download vóór akkoord, objectspecifieke configuratie, exacte beoordeling, publicatie en herpublicatie, opvolging en afscherming van oudere publicatierevisies. De meest recente publicatiecontracten vereisen de exact beoordeelde configuratierevisie.

Dit is geen bewijs van productiebeveiliging, juridische geldigheid, echte aflevering van e-mails, een werkende echte stagingomgeving of compleet aangesloten productie-API's.

## Eerst afronden, vóór uitbreiding

1. Algemene softwarecontrole op de gecorrigeerde commit bevestigen. Bij een fout de betreffende regressie herstellen; geen test uitschakelen.
2. Onboarding: de huidige gate werkt ná interne accountgoedkeuring. Gewenst is een aparte pre-approval NDA-stap bij registratie. Ontwerp een beperkte registratiescope met exact geverifieerde externe identiteit, vastgelegde juridische partijgegevens en expliciete bevoegdheid. Verifieer de binding opnieuw bij accountgoedkeuring; bij materiële afwijking opnieuw akkoord. Een registratiebewijs verleent nooit toegang tot aanbod, CRM, media, acties of andere accounts.
3. Werkelijke contractspartijgegevens: juridische entiteit, vestigingsadres, KvK-gegevens, vertegenwoordiger en bevoegdheidsverklaring. Alleen gecontroleerde historische snapshots in definitieve documenten. Geen terugwerkende reconstructie van ontbrekende gegevens uit veranderlijke CRM-velden.
4. Juridische teksten: alle eerste officiële versies beginnen bij 1. Interne conceptrevisies/snapshots tellen niet mee. Algemene NDA, afzonderlijke aanvullende clausules, koperfee en verkopersmandaat vereisen daadwerkelijke inhoudelijke en juridische beoordeling; gebruiksvoorwaarden en privacyverklaring nog uitwerken. Geen concepttekst activeren.
5. Staging: inventariseer echte deployment- en databasekoppelingen uitsluitend read-only. Maak formele, gecontroleerde migraties en runtime-adapters op basis van het echte schema; de huidige disposable fixtures zijn geen productiemigraties. Een stagingproject en domein moeten expliciet van productie en interne CRM-auth gescheiden zijn. Geen daadwerkelijke cloudconfiguratie zonder afzonderlijke instemming.
6. Stagingacceptatie: synthetische rollen en dossiers, actuele externe identiteit, verouderde/ingetrokken bewijsversies, gelijktijdige wijzigingen, gewijzigde partij, directe API-calls, documenten/media, bod/bezichtiging, mandaatopzegging en herstel. Herhaal CRM-rol/RLS/RPC/storage-controles. Leg per test het bewijs vast.
7. Pas daarna: aparte productievrijgavebeslissing. Kill switch en ontwikkelflags blijven uit totdat de betreffende vrijgave expliciet is toegestaan.

## Afbakening

Geen uitbreiding met tussenpersonen, toestemming voor commerciële doorverstrekking, automatische notificatiebezorging of nieuwe commerciële workflows voordat de bestaande basis en onboarding stabiel zijn. De eerder overeengekomen commerciële uitgangspunten blijven behouden.

## Aanvulling 30-11-2026 — onboarding en accountlevenscyclus

Op `6dbb80b2a3fd5903d279af17a862191ce35d3515` zijn Verify (5307 geslaagde tests, 19 overgeslagen), Portal database verify en CRM kandidaten UX releasecontrole groen. Registratie vóór goedkeuring, atomaire binding, teruggeven ter correctie, behoud oorspronkelijk akkoordmoment en juridische gegevens in het PDF-bewijs zijn in disposable CI geverifieerd.

Nieuwe stap: expliciete heractivatie van een opgeschort account, uitsluitend dezelfde laatste gecontroleerde contractspartij en contactpersoon, actueel niet-ingetrokken officieel platformakkoord, actuele provideridentiteit, admin, exacte accountrevisie, onafhankelijke hercontrole en referentie. Heractivatie maakt geen nieuw akkoordbewijs aan; aparte append-only audit. Definitief ingetrokken accounts blijven uitgesloten. Nieuwe CI vereist.

Open: als een bestaand bewijs voor dezelfde partij/contactpersoon en dezelfde NDA-versie onbruikbaar is of juridische gegevens materieel veranderen, mag de unieke historische bewijsidentiteit niet worden overschreven. De nieuwe registratieflow kan een bestaand bewijs in diezelfde scope niet zomaar vervangen. Ontwerp daarvoor een afzonderlijke gecontroleerde vervangings-/intrekkingsprocedure, inclusief bewijsversies en alle runtime-gates, vóór operationalisering. Geen automatische e-mails. De echte externe providerverificatie, juridische CRM-bronvelden, accountlijst en operationele API/router ontbreken nog. Niet naar productie.
