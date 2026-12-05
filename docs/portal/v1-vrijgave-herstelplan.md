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


## Blok 4 — operationele stopgrens (2 december 2026)

De automatische Verify-trigger op de ontwikkelbranch werkt. De push-run kan door de bestaande pull-requestrun worden vervangen via de concurrencygroep; een geannuleerde push is geen bewijs van een fout. De actuele commit moet via een afgeronde run worden beoordeeld. De PR blijft draft; de branch mag niet naar Vercel deployen.

De 26 fresh migratiekandidaten, de afzonderlijke juridische/account-/publicatie-/followuptransporten en de externe sessie-adapter zijn voorbereid in de ontwikkelbranch. De laatste followup- en sessieaanpassing vereist CI op 70216799f22e713f64a1401961e83cadfbb3b9ac of een opvolgende releasecommit. Eerdere groene synthetische tests zijn geen bewijs van daadwerkelijke providerintegratie.

Read-only projectinventaris op 2 december: uitsluitend het actieve CRM en de inactieve BAG-shadow zijn zichtbaar. Beide zijn uitgesloten als Connect-testdoel. Geen SQL-query, herstelactie, wijziging of projectcreatie tegen deze projecten uitgevoerd. Er is geen goedgekeurd geïsoleerd CRM/auth-projectpaar beschikbaar. Dit is een externe blokkade, niet een reden om de productiebeveiliging te versoepelen.

Vóór definitieve afsluiting van blok 4:
- Kies een afzonderlijke, geautoriseerde testopstelling (bij voorkeur lokaal of binnen bestaande CI-capaciteit zolang er geen kostenbesluit is). Controleer eerst de geschiktheid voor twee werkelijk gescheiden auth/CRM-doelen; de huidige hostvalidator ondersteunt alleen expliciet goedgekeurde Supabase-staginghosts. Lokale ondersteuning moet apart ontworpen worden, nooit door de bestaande productiegrens te omzeilen.
- Valideer werkelijke catalogus en bestaande consumers, beoordeel formele migraties en minimale rollen; pas alleen op geïsoleerde targets toe.
- Verifieer externe sessiepoort en intrekking, fysieke opslag en bestandsvalidatie, volledige serverconfiguratie en integrale HTTP-flow tegen die targets. Niet alleen fixtures.
- Rond de nog niet operationele mandaatstart-/verlengingsvarianten en notificatieverzending af of leg expliciet een overeengekomen V1-deactivering vast; geen stilzwijgende schrapping.
- Geen juridische activering, echte uitnodigingen, mailverzending of productievrijgave tijdens deze technische fase.

De voortgangscijfers van eerdere SQL-deelgebieden zijn geen percentage van operationele gereedheid. Blok 4 blijft open totdat bovengenoemde vereisten aantoonbaar zijn afgedekt. Geen nieuwe betaalde cloudresources zonder toestemming.


### Eerste geïsoleerde CI-opstelling

Verify 46978441576 en Portal database verify 46978441647 op f0dcad3 zijn geslaagd. De nieuwe dedicated PR-stap start twee tijdelijke PostgreSQL 17 containers binnen dezelfde runner, met afzonderlijke loopbackpoorten en databases. Alleen in de verse CRM-container wordt de bestaande volledig geteste candidate-rehearsal na alle asserts gecommit; de gewone rehearsal blijft rollback. Afzonderlijke fysieke loginrollen krijgen per geteste ingang uitsluitend één eerder gereviewde EXECUTE en schema-USAGE. De sessiecontainer bevat uitsluitend een synthetische sessiestore; test controleert eigen sessie, andere gebruiker, verloop en intrekking, directe tabelrechten en cross-portweigering. Containers worden op EXIT verwijderd. Geen echte Supabase Auth, storage of operationele rollen; de productiehostvalidator blijft intact. Nieuwe CI vereist. Extra CI-minuten mogelijk, geen nieuw betaald abonnement of gehost project.


### Mediaworker transport

De serverworker gebruikt de exacte bronpoort en begrensde bytea-opslagpoort met een afzonderlijke media-login. Geen bronpad uit de browser; verplicht objectgebonden bronpad, omvang, CRM-bronversie, door de vertrouwde opslagadapter geverifieerde immutable versie en digest. Een afzonderlijke verplichte validatie-/saneringspoort moet positief bevestigen en aan de inputdigest gebonden zijn. SQL controleert bij opslag opnieuw actuele publicatierevisie en bronmetadata. CI test een fysiek tijdelijk bronbestand, begrenzing en fail-closed fouten; de testvalidator is synthetisch, geen malware- of inhoudscontrole. Echte storage-immutability, providerbinding en gevalideerde productie-sanitizer blijven noodzakelijke releasepoorten. Geen daadwerkelijke CRM-opslag benaderd.


Eerste fysieke run 46981889099: beide containers en alle fresh SQL-asserts tot COMMIT geslaagd; de verbindingsproef stopte op de fixture-regex die geen cijfer in `runtime_v1_live_access` toeliet. Regex gecorrigeerd zonder rechten uit te breiden. Dezelfde fysieke proef omvat nu ook media-inname vanaf een tijdelijk bestand naar de beperkte fresh media-opslagpoort, idempotentie, stale revisie en ongewijzigde conceptstatus; validatie-attestatie blijft expliciet synthetisch. Nieuwe CI vereist.


### Contractuele start exclusiviteit

Run 46982449472 op f06f8f1: geslaagd inclusief twee fysieke wegwerpdatabases en lokale media-opslag. Nieuwe wijziging scheidt werkelijke eerste publicatie van contractuele start: standaard eerste publicatie; alternatief ontvangen akkoord of vaste datum (NL tijd). Een toekomstige start blokkeert publicatie; een eerste publicatie verschuift een reeds overeengekomen einddatum niet. Schriftelijk en digitaal akkoord, expliciete keuze in CRM, zichtbare startwijze voor verkoper, digitaal exact accepted_at. Nieuwe CI vereist. Verlengingsacceptatie, echte provider-/storageconfiguratie en daadwerkelijke verzending zijn niet met deze wijziging afgerond.


## Afsluitcheckpoint technische ontwikkelbasis — 2 december 2026

Exacte bewezen ontwikkelcommit: 02b49fcbf6457b2777425378ea7055be0bca12e2. Verify 46987531707 (verify en portal-database) en Portal database verify 46987531769 (synthetic-database, inclusief Chromium en twee fysieke wegwerpdatabases) beide geslaagd. Schriftelijke mandaatverlenging met aparte activering, actuele mandaatselectie, behoud bewijs, accountreview-meldingen in bestaande CRM-engine, 17-poorts fresh HTTP-compositie en workercontracten zijn in de ontwikkelbranch geïntegreerd. Het eerdere tijdstipconflict is gerepareerd en groen getest. Dit sluit de programmeerfase van blok 4 af als checkpoint, niet de echte infrastructuurpoort. De oorspronkelijke G2–G7 zijn niet afgevinkt. Geen nieuwe functionele V1-uitbreiding.

Vanaf dit checkpoint parallel beginnen met blok 3 (security/regressie): exacte rechtenmatrix voor alle 21 vaste stagingtransportrollen, fysieke login, uitsluitend beoordeelde EXECUTE, geen directe tabelrechten, geen rolinheritance of schema-CREATE; daarnaast complete credentialpreflight voor de 17 HTTP-poorten. CI op deze wijziging nog te bevestigen. Testlogins worden alleen in de disposable containers aangemaakt. Geen operationele rollen uitgerold.

Openstaande externe releaseafhankelijkheden blijven expliciet: afzonderlijke geautoriseerde werkelijke CRM/auth-targets, actuele catalogus en formele migraties, echte ingress/TLS/sessiecontrole, immutable storage en gevalideerde bestandscontrole, workerplanning, mailprovider/uitschrijving/dispatch (of expliciet uitgestelde activering), juridische goedkeuring, acceptatie en productievrijgave. Geen productie of nieuwe abonnementen zonder akkoord. De technische programmeerfase mag doorstromen naar security terwijl de infrastructuurkeuze nog openstaat; dit is geen verklaring dat operationele integratie of de volledige oorspronkelijke stopgrens is bereikt.


## Blok 3 — afgebakende securityregressie

Run 46989796485 op bdf4cd1 groen: 21/21 fysieke loginrollen met exacte functiegrants, geen directe tabelrechten, geen rolinheritance of schema-CREATE; gescheiden databases. De nieuwe fysieke regressie gebruikt een nieuw synthetisch account via registratie, actuele NDA, gecontroleerde CRM-binding en object-/feeakkoord. Twee afzonderlijke transacties moeten één gecommitteerd bod/bewijs/opvolging opleveren, gewijzigde replay wordt geweigerd. Noodstop en expliciet herstel met ongewijzigde aantallen en originele bewijs-ID's; gecommitteerde publicatiepauze moet wachtend bod weigeren. Dit vult de bestaande legacy-compatibiliteitstests aan met de fresh kandidaten. Nieuwe CI vereist. Werkelijke provider, beveiligingsadvies op geautoriseerde werkelijke catalogus, echte bestandsvalidatie en formele migraties blijven releasepoorten; geen claim van pentest of productiebeveiliging.


Securitycorrectie aanvraagbudget: een client boven zijn eigen limiet kan niet meer het gezamenlijke verzoekbudget blijven opmaken. Admission gebruikt een korte transactionele advisory lock per oppervlak; de bestaande globale en individuele caps blijven gelijk. Fresh en oudere compatibiliteitsrehearsal aangepast; honderden geweigerde pogingen mogen geen resterende gedeelde capaciteit gebruiken. Rotatie over veel verschillende clientkeys, lock-contention en echte ingress/fairness blijven operationele capaciteitsgrenzen. Nieuwe CI vereist.


## Blok 2 — functionele acceptatie, zonder nieuwe V1-functionaliteit

Run 46991126126 op 7f28a5b: fysieke gelijktijdige biedingen geslaagd (één bod, bewijs en opvolging); noodstop gaf lege resultsets, maar de test vergeleek het postgres Result-arraytype met een gewone array. Gecorrigeerd naar lengtecontrole, zonder het toegangsbeleid te wijzigen. Noodstop en wachtende bieding nog opnieuw te bevestigen.

Aanvullende fresh acceptatie gebruikt hetzelfde geautoriseerde synthetische account en een expliciet opnieuw vrijgegeven publicatie: actuele voorwaarden, interesse en herhaling, meerdere bezichtigingsmomenten verspreid over dagen, één CRM-kandidaat/opvolgtaak, gedeelde voortgang, eigen activiteiten, default-off voorkeuren, opt-in, preview en opt-out zonder verzending. Bestaande Chromium-run blijft daarnaast vereist voor daadwerkelijke browserinteractie op de compatibiliteitsrouter. Geen claim van operationele gebruikersacceptatie op echte infrastructuur. Nieuwe CI vereist. Verkopersontvangst/beoordeling, mandaat, juridische documenten en CRM-workspace zijn gedekt door bestaande fresh databaseasserts; echte provider, echte mails, juridische goedkeuring, bestandssanering en eigenaaracceptatie blijven vrijgavepoorten.

Verkopersacceptatie uitgebreid met echte Chromium-weergave en werkelijke fresh, beperkte seller/mandate/workspace-logins. Unieke lokale tokenhash, verplichte naam en beide vinkjes, ontvangstbewijs na refresh, daarna expliciete afzonderlijke bevoegdheidscontrole en conceptstatus behouden; nieuwe screenshots in bestaand CI-artifact. Geen uitnodigingsmail of echte verkoper. CI vereist.


### Gecontroleerde acceptatiebevinding

Run 46992111368 op e47f9e3: volledige standaard database/browserrehearsal groen; 21 fysieke rollen, concurrent bod, kill switch/herstel, gelijktijdige pauze, actuele NDA/fee, interesse, meerdere bezoekmomenten, CRM-opvolging en mail opt-in/opt-out zonder verzending allemaal expliciet PASS. Daarmee is het afgesproken blok 3 op de geïsoleerde ontwikkelomgeving bewezen. De aanvullende verkopersbrowsertest stopte op horizontale overflow bij 390 px, vóór ondertekening. Het echte SellerMandate-scherm krijgt een afzonderlijke eenkoloms-layout, compacte responsieve titel, afbreekbare lange tekst en leesbare checkboxrijen; norm blijft geen horizontale overflow. Dezelfde fysieke proef valideert bovendien de CRM-workspace via echte HTTP-handler en clientcontract vóór en na beoordeling. Nieuwe CI vereist. Blok 2 niet definitief groen totdat die test en de algemene Verify geslaagd zijn. Geen productieaanpassing.


## Blok 1 — gecontroleerde vrijgaveoverdracht

Zie `v1-vrijgavebesluit.md` voor huidige go/no-go, eigenaarsbesluiten, operationele releasevolgorde en terugval. Run 46992654675 op c0e4155 volledig groen inclusief verkoper Chromium. Nieuwe release-inventaris omvat ook brochureworker (22 afzonderlijke rollen), complete credentialpreflight en commit-gebonden CI-bewijs. Geen echte infrastructuur vrijgegeven, geen productieactie. Formele migraties en G2–G7 blijven open; releaseApproved=false. Nieuwe CI vereist.
