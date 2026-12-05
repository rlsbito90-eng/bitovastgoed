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
