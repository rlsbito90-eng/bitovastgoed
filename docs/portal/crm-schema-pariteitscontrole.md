# Bito Connect V1 — actuele CRM-schemavergelijking
Datum: 5 december 2026. **G2/G3 blijven OPEN.** Metadata-only broncontrole, geen productie-uitrol of migratiegoedkeuring.

## Bewijs en grenzen
- Exacte beoordeelde ontwikkelhead: 8d6c28ea64276002e659466f73ff8bf67df87dd9; base fe239577df5d05f9bffd06c3bfb9bd8acb6f4c0e; CI-mergecheckout 56e379fe9172d1446ce6f01e9a10204e24bcc67a.
- Database-CI 47451518058 geslaagd; artifact 15903050827, fresh-crm-authorization-review.json en fresh-restore-evidence.json geraadpleegd. De synthetische back-up/herstelproef bevestigt 75 CRM-tabellen en 1 Auth-tabel, gelijke rijvingerafdrukken, effectieve transportrechten, private functie-inhoud, cataloguspariteit, PDF-grenswaarden en gesloten hersteltoegang. Geen provideropslag of cluster-global herstel bewezen.
- De actuele CRM-projectidentiteit is via de bestaande connector bevestigd, ACTIVE_HEALTHY. PostgreSQL 17.6; afzonderlijke BEGIN READ ONLY / ROLLBACK-transacties op pg_catalog; geen bedrijfsrijen, Auth-records, geheimen, functiebody's, productieconfiguratie of opslagbestanden gelezen. Geen wijzigingen. bito_portal_private is niet geïnstalleerd.
- Vergelijking beperkt tot de 15 brontabellen in het CI-catalogusrapport; extra metadata in andere tabellen, echte functie-/triggersemantiek en volledige schema-export blijven open.

## 1. Kolomcontract
Alle 15 brontabellen aanwezig; alle 15 hebben RLS. Van 160 fixturekolommen: 138 identiek in naam, datatype en nullability; 6 niet aanwezig, 3 ander datatype, 13 uitsluitend afwijkende nullability. In 15 gevallen is het werkelijke veld NOT NULL terwijl de fixture dit niet vereist (waaronder twee datatypeverschillen). 294 extra echte kolommen. Deze telling betreft alleen de genoemde 15 tabellen; geen volledige schema-pariteit.

| Bron | Alleen synthetisch | Echt datatype anders | Echte NOT NULL, fixture nullable |
|---|---|---|---|
| object_documenten | label | documenttype: document_type i.p.v. text | bestandsnaam, created_at, documenttype, object_id, storage_path, vertrouwelijk |
| object_fotos | label | — | object_id, storage_path, updated_at |
| object_pipeline | label | — | object_id, relatie_id |
| objecten | label | status: object_status i.p.v. text | status |
| relatie_contactpersonen | label | — | naam, relatie_id |
| relaties | label | — | bedrijfsnaam |
| user_roles | — | role: app_role i.p.v. text | — |

De overige acht bronrelaties hebben geen verschillen voor de bestaande fixturekolommen. Werkelijk NOT NULL en defaults ook voor extra kolommen beoordelen vóór iedere write. Geen label-kolommen toevoegen aan het echte CRM. Lexicale inspectie van de 26 verpakte kandidaten vindt in E alleen de geprojecteerde label-aliases uit bedrijfsnaam/account-ID, niet een directe lezing van een ontbrekende bronlabel-kolom. Geen bewijs van alle dynamische dependencies of browserconsumenten.

## 2. Enumcompatibiliteit
De negen bestaande enumdefinities in assert-migration-candidates.sql komen overeen met de huidige bronlabels/volgorde: pipeline_fase, interesse_niveau, taak_prioriteit, taak_status, biedingstatus, biedingtype, bieding_richting, voorbehoud_status, volgende_actie_type.
Drie aanvullende echte enums:
- app_role: admin, medewerker.
- object_status: te_beoordelen, beschikbaar, on_hold, onder_optie, verkocht, ingetrokken, afgevallen.
- document_type: huurovereenkomst, taxatierapport, mjop, asbestinventarisatie, bouwkundig_rapport, energielabel_rapport, informatiememorandum, plattegrond, kadasterbericht, wozbeschikking, jaarrekening_huurder, fotorapport, dd_overzicht, anders.
De huidige kandidaatbron gebruikt status::text='beschikbaar', documenttype::text (plattegrond / uitsluiting informatiememorandum), en de bestaande admin/medewerker-literals. Dat ondersteunt compatibiliteit op deze specifieke predicates, maar vereist echte schema-replica-regressie. Niet automatisch de echte typen wijzigen.

## 3. Referentiële integriteit en deduplicatie
Alle zes FK-doeltabellen hebben een primaire UUID-id-sleutel: auth.users, relaties, objecten, relatie_contactpersonen, object_pipeline, taken. De 52 kandidaatverwijzingen kunnen daarom qua doelkolom aan het huidige metadata-contract worden gekoppeld. 51 NO ACTION/RESTRICT en één SET NULL (taken). Nog niet getest: echte CRM-verwijdertriggers, cascade-interacties, bewaring, soft-delete, gebruikersdeactivering en migratie van bestaande integriteit. Geen impliciete toestemming voor een destructieve delete.
Vier bestaande actieve geldige unieke indexen voor koppeling/deduplicatie zijn metadata-only bevestigd:
1. object_pipeline(object_id,relatie_id).
2. taken(owner_user_id,source_kind,source_id,source_slot), beperkt tot niet-NULL, niet soft-deleted, status open/in_uitvoering/wacht_op_reactie.
3. notification_events(user_id,occurrence_key).
4. notification_deliveries(notification_event_id,subscription_id).
De kandidaatwrites gebruiken die bestaande sleutels; dit is geen bewijs dat alle echte triggers, RLS en constraints writes toestaan. De kandidaat INSERTs naar pipeline, taken, biedingen en notification_events moeten met de echte defaults en extra verplichte velden op schema-only replica worden herhaald. Geen echte writes ter verificatie.

## 4. Harde volgende poort
De metadata is geen schema-export. Een bevoegde operator moet de geschoonde schema-only baseline volgens v1-vrijgavebesluit.md op eigen vertrouwde machine maken en lokaal controleren, zonder rijen, Auth-gebruikers, geheimen, DSN's, echte storage-data, cron/webhooks of netwerkdispatch. Vergelijk niet alleen deze 15 tabellen, maar ook alle relevante triggers, constraints, default ACL, function ownership, policies, enums, extensions, RPC en consumers; expliciete eigenaar- en grantreview. Daarna formele versioned migraties A–F in afzonderlijke wegwerpdoelen, inclusief alle bestaande CRM-regressies en echte herstelproef. Stop als pariteit of isolatie niet aantoonbaar is. Gebruik niet de productieverbinding voor restore en voer geen review-only SQL uit op live. Geen nieuwe betaalde diensten, geen productie-GO.
