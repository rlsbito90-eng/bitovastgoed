# Bezichtigingen V1 — vrijgavepakket (niet toegepast)

## Vastgelegde releasekandidaat
- Gebruikersacceptatie UX V3: goedgekeurd op 5 december 2026.
- Databaseproef: 47492518190, geslaagd.
- Werkelijke lokale Auth/REST/Storage: 47492591887, geslaagd; historische contactmutatie en gelijktijdige Storage-metadata/afronding bewezen. Geen claim over atomische object-store bytes.
- Kandidatenregressie: 47492518271, geslaagd.
- Volledige Verify: 47492518205, resultaat vóór vrijgave controleren.
- UI/agenda blijven uit.

Exacte geteste SQL Git blob-identificatie:
- supabase/migration-drafts/bezichtigingsbegeleiding_v1.sql: 8b44c1bbc7f914338d5fd40f50c14b2a1eccd12e
- supabase/migration-drafts/bezichtigingen_storage_v1.sql: 1109824046eb66ca82d8f6ca15cb16d637584e39

## Doel en controle
Uitsluitend project vyjocdlwfxrblusfngfq. De repo config.toml verwijst naar de verboden Lovable-bron; niet gebruiken voor db push of link. Gebruik expliciet project-scoped migratieprocedure. Geen nieuwe betaalde infrastructuur. Geen data-export naar GitHub.

Productie-inspectie 5 december: target ACTIVE_HEALTHY, PostgreSQL 17.6, bestaande interne RLS en vereiste kernrechten, nieuwe tabellen/bucket/functies nog afwezig. Laatste geregistreerde migratie 20261129171144. Controleer onmiddellijk vóór toepassing opnieuw.

## Preflight
1. Verifieer alle checks op kandidaatcommit en exact bovenstaande blobs.
2. Verifieer frontend target (VITE_SUPABASE_URL hostname, geen keywaarden loggen) en herstelpunt/backup beschikbaarheid via bestaande Supabase-omgeving. Geen nieuwe betaalde backupdienst.
3. Verifieer actuele constraints, andere Storage-policies en operationeel verwijder-/mergepad; documenteer expliciet dat gekoppelde contactpersonen en historische systeemcontacten niet fysiek worden verwijderd.
4. Houd UI- en agendaflag uit. Verifieer dat productie niet automatisch ongewenst uitrolt bij een migratie.
5. Pas de twee geteste SQL-transacties in dependency-volgorde toe via expliciet project-ID, registreer migration history en concrete versie; voeg pas na toepassing equivalente bestanden toe aan actieve migratiehistorie. Geen blind db push.
6. Verifieer catalogus, RLS/grants, trigger, private bucket en geïsoleerde smoke. Bestaande commerciële dossiers niet gebruiken voor testwrites.
7. Deploy frontend met flag uit; controleer kern-CRM; activeer UI alleen na bevestigde target/health. Edge-feed apart, met bestaande token-auth, geen productie-tokens delen. Legacy-agenda herplanning expliciet reconcileerbaar houden.
8. Rollback: flags uit, eerdere frontend/edgeversie herstellen. Geen tabel/bucket/record verwijderen.

## Resterende blockers
- Volledige Verify op harde releasekandidaat nog te bevestigen.
- Werkelijk frontend target en bruikbaar bestaand herstelpunt moeten onafhankelijk bevestigd zijn.
- Live agenda-abonnement/refresh en mogelijke bestaande mergepaden niet volledig bewezen. Agenda-flag gescheiden houden tot gecontroleerde proef.
- Geen productie-uitrol of migratie uitgevoerd.


## Uitvoering productie 5 december 2026

Gebruiker heeft bestaande dagelijkse herstelpunten getoond en bevestigt de frontendverbinding met het beoogde Supabase-project. Laatste herstelpunt 05:37:37 UTC; Storage-bytes vallen buiten deze backup. De afgeschermde Vercel-URL en publishable key zijn niet gewijzigd.

Laatste volledige Verify 47492926937 geslaagd. Preflight: nieuwe tabellen, functies en bucket afwezig; kern-RLS, contact-insert en pipeline-update aanwezig; taaktrigger aanwezig.

Via expliciet project-ID beide exacte geteste SQL-blobs toegepast, met succes bevestigd:
- 20261205073551 crm_bezichtigingsbegeleiding_v1
- 20261205073602 crm_bezichtigingen_storage_v1

De overeenkomstige actieve migratiebestanden zijn opgenomen met de door Supabase geregistreerde versies. Niet opnieuw uitvoeren.
Cataloguscontrole: drie nieuwe tabellen met RLS aan, authenticated leesgrant en geen anon leesgrant; 8 Storage-policies; private bucket 10 MiB met geteste MIME-lijst; vier nieuwe guard-triggers en bestaande taaktrigger actief; service_role leesgrant; nul bezichtigingsrecords. Geen commerciële data aangepast, geen bestaande Storage-objecten verwijderd. Frontend en agenda-flag nog niet geactiveerd. Geen productie-CRUD-test uitgevoerd.
