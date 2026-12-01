# Bito Connect V1 — vrijgave- en herstelplan

Status: **NO-GO voor productie**. Dit plan is een technische voorbereiding, geen akkoord of uitvoerbare productiemigratie. De ontwikkelbranch blijft uitgesloten van automatische Vercel-deployments.

## Vrijgavepoorten

| Poort | Vereist bewijs | Status |
|---|---|---|
| G1. Reproduceerbare lokale acceptatie | CI op exact releasecommit: Verify, database/Chromium, relevante CRM-regressies; visuele beoordeling | Eerdere integrale runs geslaagd; nieuwste wijziging nog te bevestigen |
| G2. Migratiekandidaat | Gevalideerde werkelijke CRM-catalogus, expliciete mappings, eigenaars en minimale grants, migratievolgorde en hersteltest op geïsoleerde schema-replica | Open |
| G3. Interne CRM-grens | Werkelijke CRM-consumenten, RLS en RPCs, Storage, bestaande administrator en herstelpad; security advisors beoordeeld | Open |
| G4. Externe identiteit en hosting | Expliciet gekozen en goedgekeurde afzonderlijke auth-omgeving, geteste echte sessie-intrekking, server-only rolverbindingen, TLS, ingress en gedeelde rate limiter | Open |
| G5. Bestandsketen | Bronversie/immutability, server-only ingest, controle/opschoning, expliciete vrijgave en intrekking, echte PDF- en fototests | Open |
| G6. Juridische vrijgave | Goedgekeurde definitieve NDA, fee-afspraken, verkopersmandaat, privacyverklaring en bewaartermijnen; geen concept activeren | Open |
| G7. Operationele proef | Geautoriseerde testgebruikers, observatie van fouten, dubbele biedingen onder concurrentie, capaciteit en herstel, gecontroleerde vrijgavebeslissing | Open |

Alle poorten moeten positief zijn; groen CI alleen is geen productiegoedkeuring. Ontwerpinput (objectdataroom, eventuele toegangscode) verandert deze grenzen niet. Geen nieuwe betaalde diensten zonder expliciet kostenbesluit.

## Migratievoorbereiding

1. Download de metadata-inventaris uit de nieuwste geslaagde database-CI. Deze beschrijft uitsluitend de synthetische catalogus: tabellen, kolomtypen, functies, eigenaars, uitvoerrechten, RLS-policy's en verwijzingen naar fixturevelden. Geen echte data of SQL-functie-inhoud.
2. Vergelijk op basis van een opnieuw bevestigde, geautoriseerde read-only CRM-catalogus. Beide bestaande projecten (actief CRM en BAG-shadow) blijven tijdens deze ontwikkelronde buiten scope. Inventariseer ook de consumers buiten de CRM-webapp. Een tekstuele fixtureverwijzing is een aanwijzing, geen complete dependency graph.
3. Ontwerp formele migraties A t/m F in volgorde van de eerder vastgelegde afhankelijkheden. Geen bulkpromotie van testrollen, testissuers, fixturetabellen of historische bypassfuncties. Start uitgeschakeld; houd juridische concepten inactief.
4. Test iedere kandidaat tegen een verse, geïsoleerde schema-realistische omgeving, inclusief bestaande CRM-consumenten. Controleer per functie actor-binding, grants, eigenaars, search path, RLS, referentiële integriteit en compatibiliteit. Los bevindingen op voordat een definitieve migratie wordt aangeboden.
5. Leg exacte migratie-identificaties, releasecommit, CI-bewijs en terugvalplan vast. Laat de technische en juridische beslissingen expliciet goedkeuren. Pas daarna kan een afzonderlijke productie-uitrol worden overwogen.

## Incidentprocedure (voorbereid, niet uitgevoerd in productie)

- Stop nieuwe externe aanvragen op de hosting/routergrens en schakel de portaal-kill-switch uit via een vooraf goedgekeurde beheerprocedure. Trek zo nodig de toegang tot de specifieke externe sessies in. Geen verwijdering van accounts, biedingen, bewijsregistraties of audit.
- Bevestig dat nieuwe registraties, aanbod, bestanden en commerciële acties worden geweigerd. Controleer of lopende transacties zijn afgehandeld; een kill switch trekt reeds gedownloade documenten niet terug.
- Bewaar minimale incidentinformatie, bepaal de oorzaak en controleer CRM-functionaliteit afzonderlijk. Houd juridische historie intact; herstel niet met een destructieve downgrade.
- Herstel uitsluitend na verificatie van rechten, geldige mandaten, voorwaardenversies, gegevensintegriteit, bronbestanden en configuratie. Een eerder geblokkeerd of opgeschort account mag niet automatisch terugkeren. Hervat met expliciete vrijgave en gecontroleerde beperkte toegang.

## Lokaal bewijs

De kill-switch rehearsal in `assert-v1-release-recovery.sql` simuleert uitschakeling en expliciet herstel in een rollbacktransactie. De test controleert positief toegankelijke details, foto en brochure vóór de stop; weigering van externe reads, registratie, interesse en objectakkoord tijdens de stop; ongewijzigde aantallen accounts, biedingen, bewijs, events en publicatieversies; en herstel van de oorspronkelijke bewijs-ID. Dit bewijst geen productie-ingress, lopende providerrequests of al gedownloade documenten. Het catalogusartifact en de expliciete branch-deploymentcontrole worden opgenomen in dezelfde bestaande CI-job. Alle nieuwe controles moeten nog groen worden.

## Feature freeze en resterende werkpakketten

Vanaf deze fase geen uitbreiding buiten de noodzakelijke V1-kern. Zes resterende werkpakketten, inclusief het huidige notificatieblok; geen tijdsinschatting of garantie op zes gespreksrondes.

1. Notificatie/opvolging: default-off voorkeuren (database/Chromium CI 46763858131 geslaagd; algemene Verify nog niet definitief), dry-run sleutels en bestaande CRM-engine mapping. Geen mail activeren zonder uitschrijving en gecontroleerde dispatch; eventueel uitgeschakeld bij eerste release.
2. Formele migraties en CRM-grens: actuele catalogus, reconciliatie, beoordeelde migratiekandidaten, geïsoleerde rehearsal en bestaande CRM-consumenten.
3. Operationele infrastructuur: expliciete keuze en kostenakkoord voor echte auth, hosting, storage, beperkte verbindingen, rate limit, sessie-intrekking; geen betaalde resources zonder akkoord.
4. Juridische/commerciële vrijgave: goedgekeurde NDA, koperfee, verkopersmandaat, privacy en bewaartermijnen.
5. Integrale acceptatie op geautoriseerde werkelijke configuratie, testaccounts en testbestanden; geen ongevraagde echte mails.
6. Gecontroleerde livegang na expliciete toestemming, beperkte eerste gebruikersgroep, nacontrole en noodstop.

De releasepoorten G1–G7 blijven leidend. Werkpakketten kunnen aanvullende herstelrondes vragen. De actieve CRM- en BAG-shadow-database blijven buiten scope van deze ontwikkelronde. Productie en automatische branchdeployments blijven geblokkeerd.
