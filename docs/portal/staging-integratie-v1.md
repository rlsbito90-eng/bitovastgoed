# Bito Connect v1 — stagingintegratie en vrijgavegrenzen

## Gevalideerde uitgangsstand

Commit `6e8f3e2b58ef44d7501b7b5bfc31af9fc41cc43b`: Verify 5.311 tests geslaagd (21 overgeslagen), aparte Portal database verify en CRM kandidaten UX releasecontrole geslaagd. De afzonderlijke CRM prioriteit/ondernemingencontrole is overgeslagen. De volledige persoonlijke bewijsvervangingsketen is geslaagd, inclusief HTTP en beide historische PDFs.

- https://github.com/rlsbito90-eng/bitovastgoed/actions/runs/46455045809
- https://github.com/rlsbito90-eng/bitovastgoed/actions/runs/46455045790
- https://github.com/rlsbito90-eng/bitovastgoed/actions/runs/46455045826

## Inventarisatie 30-11-2026 (uitsluitend read-only)

- Vercel-team: één zichtbaar project, `bitovastgoed` (Vite). Geen afzonderlijk Connect-project zichtbaar. Git-deploymenttarget en backendkoppeling niet bewezen door projectmetadata alleen.
- Supabase: één actief project en één inactief BAG-shadowproject. Geen afzonderlijk Connect-auth- of stagingproject aangetroffen in deze inventarisatie. Het bestaande actieve project niet als staging gebruiken. BAG-shadow niet hergebruiken.
- Geen secrets of productiegegevens opgehaald. Geen project, database, domein, featureflag of deploymentinstelling gewijzigd.

## Integratie in de ontwikkelbranch

1. CRM-bronmapping: hergebruik `relaties.bedrijfsnaam`, `kvk_nummer`, `vestigingsadres`, `vestigingspostcode`, `vestigingsplaats`, `vestigingsland`, `soft_deleted_at` en `relatie_contactpersonen.naam`, `email`, `relatie_id`. Exacte onafhankelijke juridische vergelijking in `crmPartyMatch.ts`, nog niet aan de echte transactielaag verbonden. Geen inferentie van vertegenwoordigingsbevoegdheid uit commerciële velden. Controleer expliciet model voor meerdere juridische entiteiten per relatie; geen impliciete primaire bedrijfsnaam bij een andere onderneming.
2. Admin-accountlijst: maximaal 20 per pagina, UUID-keyset, alleen CRM-admin via interne token en SQL-rolcontrole. Providerissuer/subject blijft server-intern; externe contactmatch op geverifieerde e-mail. Bij meer dan tien matches geen selectie. Aantallen in UI zijn per pagina.
3. Statusbeheer: afwijzen, opschorten, intrekken en herbeoordelen via aparte, beperkte opdracht met verwachte accountrevisie. Goedkeuren via deze route verboden; bestaande gecontroleerde onboardingroute behouden.
4. UI: Beheer > Bito Connect – investeerdersaccounts, afzonderlijk van CRM-gebruikersbeheer. Alleen opt-in `VITE_CONNECT_ACCOUNT_ADMIN_ENABLED=true` en actuele CRM-admin. Laden op verzoek; per-account contactopties; vernieuwen na mutatie. Standaard uit. Geen operationele API-router aangesloten.
5. Externe identiteitsdirectory: opt-in serveradapter voor `auth.admin.getUserById` op exact afzonderlijke externe issuer, zonder CRM-secret en zonder metadata-autorisatie. Alleen huidige geverifieerde email; ban/verwijdering/anoniem/afwijkende subject geweigerd. Geen echte provider aangeroepen. Referentie: https://supabase.com/docs/reference/javascript/auth-admin-getuserbyid en https://supabase.com/docs/guides/auth/users.
6. SQL/HTTP/contract/UI-regressies voor accountlijst, accountgebonden matchopties, statustransities, paginering, geen issuer/subject in browserrespons, admin- en externe identiteitsscheiding. De databaseadapter is uitsluitend de wegwerpfixture `portal_ci`; niet omzetten door alleen de database-URL te wijzigen.

## Vereiste aparte stagingomgeving — nog niet ingericht

| Onderdeel | Vereiste |
|---|---|
| Staging CRM | Eigen testdatabase, eigen interne auth, alleen synthetische relaties en objecten; geen kopie van echte klantgegevens |
| Externe Auth | Afzonderlijk staging Auth-project, nooit dezelfde issuer als CRM of productie |
| Frontends | Afgeschermde CRM-preview en afzonderlijke Connect-build (`npm run build:portal`), geen interne CRM-assets of sourcemaps in Connect |
| Backend | Werkelijke router voor interne/externe API's, afzonderlijke beperkte DB-credentials, vaste issuers en origins, distributed rate limiter; geen browser direct op private schema |
| Media | Afzonderlijke private stagingbucket; geen echte CRM-documenten of herbruikbare openbare URLs |
| Secrets | Uitsluitend geconfigureerd door bevoegde operator in serveromgeving; nooit in Git, chat of VITE-variabelen |
| Beveiliging | Default-off flags, geen echte e-maillevering, geen gedeelde productie-auth of database, beperkte logs zonder PII |

## Blokkerende controles vóór het aanzetten van de stagingflags

- Exacte omgeving/projectidentiteit en toegang vaststellen; cloudinrichting en kosten eerst expliciet goedkeuren. Geen automatische productie-deployment.
- Formele migraties genereren uit onafhankelijk geteste staging-schemawijzigingen; de CI-fixtures blijven testbestanden. Herbeoordeling CRM RLS/RPC/storage, bestaande gebruikersbootstrap en alle interne consumers.
- Real-world approval/reactivation must compare the verified provider email, selected CRM contact and actual legal source fields in the authorized transaction, with current contact/relation locking or equivalent revision validation. Current isolated proof bridge checks synthetic labels and explicit manual review; the new comparison helper and inbox matches alone do not satisfy this release gate. Prevent direct API bypass.
- Changed legal party or representative: block any automatic reuse of object NDA, fee evidence or permissions, including previously linked scope. Build or keep a fail-closed review path; do not activate for unreviewed changes.
- Provider revocation/session validity, short JWT lifetime and identity/email changes must invalidate access consistently on all external endpoints; verify actual provider behavior, not only mocked user lookup.
- Verify actual admin role on every call; non-admin, stale revision, missing provider, wrong issuer, duplicate matches, stale contact and changed party fail closed.
- Only after CI and these checks: first isolated end-to-end acceptance through actual browser and backend. Keep all legal concept texts inactive until explicit content/legal approval.

## Practical acceptance (synthetic only)

1. Register and verify email; accept official synthetic NDA; no offer access.
2. Admin account appears in the CRM account list; verify exact contact match, review legal entity, approve once; original proof date survives.
3. Request correction, resubmit, then approve. Suspend and reactivate with unchanged valid proof; reject/reopen/revoke with audit.
4. Replace invalid personal proof without changing legal document version; historical PDF and no old-proof fallback.
5. Publish approved synthetic object only with verified seller mandate. Check separate object NDA and buyer fee gating and proof history.
6. Verify account and object isolation, direct API access, no private paths, expired/revoked links, concurrent changes, false identities and roles.
7. Record explicit acceptance per scenario, build/commit/migration IDs, test environment identities, and rollback/kill switch. No live customers, no production release.

## Aanvulling — integraal ontwikkelblok 30-11-2026

### Geverifieerde basis

Commit `fefb2a8dcbcc1ea6108a65a12f34c5413895b7ac`: Verify 5.319 tests (22 overgeslagen), 969 bestanden geslaagd; Portal database verify en CRM kandidaten UX releasecontrole groen. Aparte prioriteit/ondernemingencontrole overgeslagen.

- https://github.com/rlsbito90-eng/bitovastgoed/actions/runs/46461161417
- https://github.com/rlsbito90-eng/bitovastgoed/actions/runs/46461161631

### Nieuwe integratie

- `onboarding-verified-crm-source.sql`: restrictieve wrapper voor goedkeuren en heractiveren, actuele geverifieerde e-mail uit de serverprovider, volledige bestaande juridische bronvelden, relatie- en contactrijvergrendeling in dezelfde transactie. Oude goedkeurings- en heractivatiecommando's niet langer rechtstreeks uitvoerbaar voor de runtime-reviewworker na installatie. Geen nieuwe legal scope bij eerder gebonden account; ook ongebonden historische bewijzen blokkeren. SQL/HTTP-regressie groen op `926a4452ac2c3cbe0839bbbf12c73cdb6ee19e76`, run 46489313431.
- `connectStagingRouter.ts`: expliciete paden en scheiding interne CRM, externe investeerder en verkoper. Geen wildcard of oude accountreviewroute, ontbrekende adapters blijven 503, uitsluitend POST en exact toegestane origin, private/no-store responses. De router is in de nieuwe broncontrole-integratie gebruikt; database-run 46489725521 op `bd4008ddd0e4ae8ecc017caac2a218cdfac8d496` groen.
- `connectStagingComposition.ts`: expliciete opt-in stagingconfiguratie; projectallowlist, uitsluiting van productie/shadow, afzonderlijke interne en externe issuer, bestaande tokenverifiers en actuele externe directory, rate-limit port en concrete bestaande HTTP-handlercompositie. Geen netwerk-/projectconfiguratie bij import; geen live runtime credentials. Ontbrekende versioned aanbod-/media-adapters worden niet automatisch door oude workflows vervangen. Nieuwe CI vereist.

### Read-only bronverificatie van het daadwerkelijke CRM-schema

Metadata uit information_schema/pg_catalog bevestigd; geen dossiers, e-mails, persoonsgegevens, secrets of productie-inhoud gelezen.

| Bron | Bevestigd / afwijking |
|---|---|
| public.relaties | bedrijfsnaam, kvk_nummer, vestigingsadres, vestigingspostcode, vestigingsplaats, vestigingsland, soft_deleted_at |
| public.relaties.handelsnamen | ARRAY, NOT NULL; handelsnamen zijn geen zelfstandig geïdentificeerde juridische rechtspersonen |
| public.relatie_contactpersonen | naam, email, relatie_id, persoon_id (uuid NOT NULL), unique(relatie_id,persoon_id); FK relatie_id met ON DELETE CASCADE |
| Relatie/contact activering | echte relaties hebben soft_deleted_at; geen portal_ci_actief of label kolom op werkelijke contacttabel. Vóór migratie expliciet operationeel intrekkings-/actiefbeleid vastleggen, niet een synthetische vlag veronderstellen |
| RLS | relaties, relatie_contactpersonen, user_roles RLS aan; FORCE RLS uit. Dit bewijst niet dat alle policies/grants voldoende zijn |
| bito_portal_private | geen kolommen/tabellen aangetroffen bij de metadataquery van het actieve project |

De huidige test-SQL gebruikt bestaande veldnamen maar ook synthetische label/actief-kolommen in oudere kernfuncties. Die mogen in een echte migratie niet ongemerkt worden gekopieerd. Ook moet de bestaande ON DELETE CASCADE voor contactpersonen worden afgestemd op historische bewijsbewaring en referentiële restricties, zonder normale CRM-verwijderprocessen te breken. Geen juridische entiteit afleiden uit handelsnaam of gedeelde persoon-ID.

### Formele migratievolgorde (voorbereid, NIET uitgevoerd)

1. Maak uitsluitend na expliciete toestemming geïsoleerde staging CRM-database en externe Auth-project aan. Bevestig projectrefs, regio/kosten, domeinbescherming, onafhankelijke credentials en synthetische dataset. De huidige actieve CRM en inactieve BAG-shadow zijn uitgesloten.
2. Breng bestaand CRM-schema en migratiegeschiedenis reproduceerbaar naar staging met schema-only, geen productiedata. Verifieer rollen, auth bootstrap en private opslag. Leg baseline vast.
3. Leid stagingmigraties af uit de geteste concepten in `docs/portal` en de afhankelijkheidsvolgorde in `scripts/portal/verify-database.sh`: CRM-afscherming/bronnen, account+audit, publicaties/media/brochures, verkopersmandaat, versieregister/bewijzen, officiële documenten, voorwaardenconfiguratie, onboarding/accountlevenscyclus, inbox en verified-source. Synthetische rollen, wachtwoorden, testissuers, fixture-data, rollback-tests en duplicatieve functieversies niet als productie- of stagingmigratie kopiëren.
4. Ontwerp echte contact-actiefpredicate en verwijder-/intrekkingsbeleid, gebruik actuele legal source mapping en expliciete juridische entiteit. Voeg provider-email-at-acceptance en actuele contact/partij/identity-verificatie bij alle externe access gates toe vóór vrijgave; de nieuwe wrapper controleert goedkeuring/heractivatie maar nog niet iedere latere CRM-mutatie of sessie-intrekking.
5. Formele migration files alleen uit beoordeelde schemawijzigingen in geïsoleerde staging genereren; review advisors, RLS/grants, storage, dependency graph, hash, rollback/kill switch. Geen migration toepassen op bestaand actief project.
6. Verbind echte beperkte database- en objectstorage-adapters met de servercompositie, distributed rate limiter, provider directory en expliciete versioned list/detail/media. Eerst CI, daarna live stagingacceptatie via browser. Test dat foutieve projecten en origins niet opstarten.
7. Geen echte documenten of mails; synthetic officiële NDA's alleen in staging. Definitieve juridische teksten apart beoordelen. Productievrijgave afzonderlijk.

Open blokkade: er is geen geautoriseerde aparte cloud-stagingomgeving. Geen echte migraties, deployment, secretconfiguratie, productiedatabaseaanpassing of extra kosten geïnitieerd. De volgende fase vereist afzonderlijk akkoord op de staginginrichting en kosten, niet opnieuw een reeks geïsoleerde features.

## Besluit — kosteloze ontwikkelroute V1 (30-11-2026)

De eigenaar kiest expliciet voor ontwikkeling zonder aanvullende betaalde testomgeving. Dit besluit vervangt de eerdere cloud-stagingblokkade voor verdere ontwikkeling, maar niet de vrijgavecriteria voor productie.

- Geen nieuwe Supabase-projecten, branches, Vercel-projecten, betaalde diensten of cloudresources. Actieve CRM en BAG-shadow blijven uitgesloten.
- GitHub Actions op bestaande standaard runners en lokale wegwerpdatabases met uitsluitend synthetische gegevens; geen betaalde runners, extra opslag of cloud-auth. Bij dreigende extra kosten stoppen.
- Automatische Vercel-deployments voor `feat/investeerdersportal-fundering` zijn in vercel.json uitgeschakeld. Controleer daadwerkelijke providerstatus; geen handmatige deployments.
- Gebruik de bestaande PostgreSQL 17 fixture en guard in scripts/portal/verify-database.sh. Geen echte CRM-connectie of secrets. Bouw een afzonderlijke schema-realistische fixture op uit bevestigde metadata, niet uit productiegegevens; houd synthetische testrollen buiten formele migraties.
- Test actuele relation/contact binding, juridische partij, intrekking en sessievaliditeit, versioned aanbod/media en backendcompositie via geïsoleerde adapters. Test dubbele identiteiten, directe toegang, oude links, concurrerende wijzigingen en ontbrekende dependencies fail-closed.
- Test interne CRM en externe portal met afzonderlijke gesimuleerde issuers, fictieve gebruikers, private testopslag en geblokkeerde echte mail. Bewijs per scenario of het een unit-, database-, HTTP- of echte browser/provider-test betreft; simulatie is geen provideracceptatie.
- De formele cloudmigratie, echte provider/session/revocation, hosting, storage, distributed rate limiter en afgeschermde browseracceptatie blijven open tot afzonderlijk geautoriseerde geïsoleerde acceptatie. Geen versoepeling van security of juridische vrijgave om kosten te vermijden.
- Geen merge naar main, productievrijgave of activering van juridische concepten zonder afzonderlijk akkoord.

## Acceptatie-update — 1 december 2026

**Bewezen geïsoleerde basis:** commit `5da6512bdcd744f1ead31bc0988a43da3170cd9b`: Verify 46674878076, Portal database verify 46674878175 en CRM kandidaten UX-releasecontrole 46674878305 geslaagd; prioriteiten/ondernemingencontrole overgeslagen. De strikte V1-flow voert de bestaande versiegebonden publicatie- en actiecommando's uit op synthetische PostgreSQL-gegevens en draait testtransacties terug. Deze flow omvat NDA, aanbod, media, brochure, interesse, bezichtiging, fee, bod, centraal CRM-bod, opvolging, activiteiten en opschorting. Dit is geen daadwerkelijke browser-, cloud- of provideracceptatie.

**Nieuwe wijzigingen, CI nog te bevestigen:**
- `contact-access-control.sql` en assert-bestand: afzonderlijke geauditeerde blokkadestatus per CRM-relatie/contactlidmaatschap; admincontrole, revisiecontrole en transactievergrendeling. Blokkering schort gekoppelde goedgekeurde accounts op. Deblokkering geeft geen accounttoegang terug; afzonderlijke geverifieerde heractivatie blijft vereist. Contactselectie, broncontrole en live access respecteren blokkade. Historische fixturekolom portal_ci_actief blijft voorlopig in tests; geen voorstel voor nieuwe actieve CRM-kolom. Admininterface, beperkte transportadapter en formele migraties ontbreken nog.
- Accountstatus controleert voor staging ook de actuele juridische koppeling; initiële registratie en opgeschorte accounts vereisen geen goedgekeurde-accountcheck. Het aanbodscherm herstelt zijn laadstatus bij vernieuwing van de geautoriseerde lijst.

**Open vrijgavevoorwaarden:** daadwerkelijke afzonderlijke authenticatiesessieverbinding (geen cloudresources of nieuwe credentials geconfigureerd), beperkte adapters en afgeschermde browseracceptatie, echte CRM-bron- en rechtenreconciliatie inclusief verwijder-/intrekkingsbeleid, concurrerende wijzigingsscenario's, operationeel contactbeheer, formeel beoordeelde migraties, onafhankelijke goedkeuring van juridische teksten. De sessiefunctie en mockcontroles zijn geen bewijs van werkelijke providerintrekking. Ontwikkelbranch blijft buiten automatische Vercel-deployment. Geen merge of productiewijziging; geen aanvullende betaalde omgeving.

## Acceptatie-update — 1 december 2026, HTTP en lokale browser

**Bewezen:** commit `412fe404315b710889f55743d91068c64b4c0805`, Verify 46687096706 en Portal database verify 46687096739 groen inclusief contactbeheer. Commit `e978714e7a3efbc9352f5d0e7aad7267d3a5d5d5`, Portal database verify 46710917749 groen. Het CI-log bevestigt expliciet `v1Http.integration.test.ts` (1 geslaagde test) en `PORTAL_DATABASE_VERIFY_PASS`. Vier daadwerkelijke beperkte loginrollen voor aanbod, acties, contactbeheer en sessiecontrole, per run willekeurig gegenereerde fixturewachtwoorden, vaste SQL en controle van de werkelijke rol/database. De HTTP-route gebruikt synthetische providerbewijzen, niet de echte Supabase-provider. De sessietest toetst een aanwezige en verwijderde synthetische sessie; dit bewijst nog geen werkelijke providerlogout. De HTTP-test verricht uitsluitend testtransacties in de wegwerpdatabase en laat die achter voor de vernietiging van de fixture.

**Optionele lokale browseracceptatie, nog niet uitgevoerd:** de afzonderlijke fixture onder `docs/portal/browser-fixture` gebruikt de werkelijke PortalApp, aanbod-, voorwaarden- en activiteitclients. `portal-server/v1-browser-acceptance.mjs` start een uitsluitend op 127.0.0.1 gebonden Vite-server zonder reguliere buildconfiguratie; browser-API-verzoeken gaan in-process naar de bestaande beveiligde router. Andere netwerkorigins worden geblokkeerd. Geen echte mail, externe accounts, hosted preview of production entrypoint. De browserroute vervangt de muterende HTTP-deelstappen in dezelfde verse fixture (geen dubbele testbiedingen). De test is bedoeld voor aanvullende NDA, detail, brochuredownload, interesse, bezichtiging, fee, bod, activiteiten en het verwijderen van zichtbare toegang na contactblokkade. PDF/media in deze specifieke transportfixture zijn synthetische bytes; dit is geen visuele PDF- of fotokwaliteitsacceptatie.

### Herhaalbare uitvoering zonder nieuwe cloudresources

- Voorwaarde: uitgecheckte ontwikkelbranch, Node/npm, PostgreSQL 17 en psql, reeds geïnstalleerde Playwright Chromium-browser, volledig verse lokale testdatabase met de expliciete fixtureconfiguratie die `scripts/portal/verify-database.sh` vereist. Gebruik nooit de actieve CRM- of BAG-shadow-database.
- Normale verificatie: bestaande `bash scripts/portal/verify-database.sh` met de expliciete lokale fixturevariabelen. Browser blijft standaard uit.
- Browservariant op een **nieuwe lege wegwerpdatabase**: `BITO_PORTAL_BROWSER_CI=1 bash scripts/portal/verify-database.sh`. Chromium kan lokaal via het reeds aanwezige Playwright-pakket worden geïnstalleerd; geen betaalde browserdienst vereist. De huidige sessie had geen uitgecheckte repository of PostgreSQL-installatie, dus geen uitgevoerde browsertest claimen.
- De echte externe provider, live CRM-rechten en formele migraties, distributieve rate limiting, juridische vrijgave en productievrijgave blijven afzonderlijke acceptatiepoorten. Testfixturebestanden mogen niet rechtstreeks worden uitgerold.

## Acceptatie-update — 1 december 2026, browser en visuele beoordeling

**Bewezen op commit `35f82bdccb3b95692fe1eef90fc582c850820cc5`:** Verify 46727865708, Portal database verify 46727865441, CRM kandidaten UX-releasecontrole 46727865554 geslaagd; prioriteiten/ondernemingencontrole overgeslagen. Chromium draait daadwerkelijk in de bestaande Ubuntu 24.04 CI-job. De volledige externe gebruikersroute en horizontale-overloopcontroles zijn uitgevoerd. Artifact 15533455877 bevat zes screenshots (aanbod, detail en activiteiten op 1280 en 390 px) en twee PDF-bestanden. Beide PDF-bestanden zijn byte-identiek (SHA-256 6991bc638c9ee2a0fd83c8f01952a672d12c7d4cf2f4c650fdb3952881550186), 2 A4-pagina's. Beide pagina's zijn gerenderd en samen met de zes screenshots visueel bekeken. Geen overloop of defecte illustratie vastgesteld; de minimale synthetische propositie bewijst geen volledige dossierlay-out. Twee verbeterpunten: een enkel aanbod vult onnodig de desktopgrid; een propositie met uitsluitend foto's toont een onjuiste leegmelding bij documenten.

**Opvolging:** commits 291acd982b8a71adc9087e5c58e14bf26db01fb4 (documentmelding), 1c6bf3a4d54a11e0e7e10f4c1772c25e3ba110cc (kaartgrid) en 41ebaba8200e2b71e85001be7004018f53373dc8 (browserregressie). Nieuwe CI-resultaten nog te bevestigen. De visuele gegevens zijn volledig synthetisch; geen echte accounts, objecten, documenten of e-mail. Geen releasegoedkeuring.

## Migratievoorbereiding V1 — uitvoeringsvolgorde en grens

De geïsoleerde fixtures zijn bewijs van gedrag, **geen** deploybare migraties. De bestaande conceptbestanden zijn vertrekpunten en niet gelijk aan de uiteindelijke geteste schema-opbouw. Gebruik onderstaande volgorde om per onderdeel een gereviewde migratiekandidaat te ontwerpen, testen en reconciliëren met de werkelijke CRM-catalogus. Niets onder `supabase/migrations/` aanmaken of toepassen totdat de lokale kandidaat is samengesteld en beoordeeld. Geen wijziging aan actieve Supabase-projecten.

| Blok | Geteste bron / ontwerp | Nog te reconciliëren voordat een formele migratie mag worden gemaakt |
|---|---|---|
| A. Private fundering en accounts | databasefundering.concept.sql; accounttransacties; runtime-account-status; onboarding NDA, review, correcties, heractivatie, verified-source | Schema niet blootstellen aan Data API; initiële kill switch uit; vervang testissuer door expliciete geconfigureerde issuer; bewijs actor/relation/contact; toets restrict-FK versus bestaande CRM-verwijderprocessen, historie en eventuele herbeoordeling |
| B. CRM-bron en contactbevoegdheid | crm-broncontract.concept.sql; onboarding-verified-crm-source; contact-access-control | Gebruik bevestigde velden bedrijfsnaam, KvK, vestigingsadres/postcode/plaats/land, naam/email, relatie_id, persoon_id, soft_deleted_at; geen label of portal_ci_actief; huidige lidmaatschap + juridische partij + portal-contactblokkade. Handel verwijdering, gewijzigde email of partij fail-closed af; geen automatische reactivatie |
| C. Publicatie en verkopersmandaat | publicatiemandaat.concept.sql; publicatie lifecycle, exclusive-mandate, seller-permission, mandate-renewal; versiegebonden configuratie | Objectstatus werkelijk beschikbaar, niet gearchiveerd of verwijderd; expliciete toestemming en gecontroleerd mandaat; geen wijziging intern-vertrouwelijk of automatische publicatie. Juridische templates niet activeren zonder akkoord |
| D. Extern aanbod en bestanden | publication-detail/media/brochure; versioned-offer-read; brochure-generation | Vervang synthetische bytecatalogus door beoordeelde immutable bestanden; bronvalidatie en decode/re-encode, PDF-review/sanering, digest en release scope. Externe lezers uitsluitend vrijgegeven revisie en geen interne IM/storagepaden |
| E. Akkoorden en acties | versioned terms, agreement cutover, versioned-action-runtime, interest/viewing/bid/activities | Juridische pinning + live bevoegdheid per transactie; bevestig schema en bestaande CRM-writes voor pipeline, biedingen, taken en audit. Voorkom dubbele inzendingen en toets gelijktijdige intrekking/publicatie/wijziging |
| F. Transport en auth | connectStagingComposition; beperkte HTTP/SQL-adapters; session verifier | Gescheiden echte auth-issuer en CRM; betrouwbare sessiecontrole, server-only rolcredentials, geconfigureerde TLS en distributed rate limiting; geen testlogins of providerstubs in release. Externe auth-projectkeuze en kosten moeten afzonderlijk akkoord zijn |
| G. Uitrol en herstel | staging-integratie, crm-beveiliging-vrijgave | Lokale schema-realistische rehearsal inclusief bestaande CRM-consumenten, RLS/grants/definer-eigenaars, advisories en migratiegeschiedenis; herstel via kill switch, geen destructieve rollback van audit of akkoorden. Eerst expliciete technische/juridische goedkeuring, pas daarna gecontroleerde release |

**Niet overnemen uit testfixtures:** `portal_ci_*` rollen, velden en settings; `test_issuer`; vaste test-UUID's; synthetische accounts en templates; fixturewachtwoorden; vervangende public.objecten- of auth-tabellen; test-only beleidsregels; test- of browserfixture als productie-entrypoint. Gebruik geen globale find/replace om rollen of predicates te promoveren; documenteer expliciet per functie de eigenaar, minimale rechten, invoer, uitvoer en legacy-bypasscontrole.

**Uitvoerbare migratie blijft geblokkeerd:** catalogusvergelijking is gebaseerd op eerdere read-only metadata, niet op een nieuw bevestigd productieschema. Geen geïsoleerde echte provider of definitieve migratieomgeving geautoriseerd; de twee bestaande projecten blijven buiten scope. Browseracceptatie met synthetische identiteit is geen volledige live-provideracceptatie. De eigenaar heeft geen productievrijgave gegeven.

## Bronreconciliatie — blok A/B en B/C/D

Bewezen op commit `07578d08f79d319bf654f557860750852694bb49`: Verify 46741680077, Portal database verify 46741680128 en CRM kandidaten UX-releasecontrole 46741679895 geslaagd (prioriteitencontrole overgeslagen). De nieuwe account-source-cutover voert de goedkeuring, heractivatie, snapshot en live toegang uit met werkelijke CRM-veldnamen terwijl oude fixturevelden opzettelijk onjuist zijn. De volledige HTTP- en Chromium-route blijft groen.

Nieuw, CI nog te bevestigen: `offer-contact-source-cutover.sql` (ff5a5a0a01e9e049dd38eab5aa18eedc662c13e7) en `assert-offer-contact-source-cutover.sql` (60873e3755422e810024da79930ce82fceefbb7e). Acht functies gebruiken de huidige relation/contactkoppeling, soft-delete en de afzonderlijke portaalblokkade in plaats van de fictieve actieve-contactkolom. De gedeelde boolean-helper is niet toegankelijk voor browserrollen of de beperkte offer-reader. Getest te worden: locked discovery, platform NDA, object NDA, detail, lijst, eigen bewijzen, actuele objectstatus (verkocht/gearchiveerd/verwijderd), intrekking verkoperstoestemming en verwijderde relatie. Daarna loopt de volledige HTTP- en Chromium-route met de oude contactflag opzettelijk false. Historische fixturetests en interne publicatieschrijfroutes blijven afzonderlijk.

Open: `portal_ci_beschikbaar` en `portal_ci_toestemming` in publicatiepaden en enkele historische contact-/labelgrants. Niet blind verwijderen: het huidige toestemmingsversienummer moet worden gereconciliëerd met de expliciete seller_permissions en exclusive_release_pins, inclusief publicatie, herpublicatie, vervanging, intrekking, brochure en media. De bestaande expliciete checks zijn niet versoepeld. De migratievoorbereiding is nog geen formele migratie; geen actieve database of provider gewijzigd.

## Blok C/D/E — publicatie, bronbestanden en transactiegrenzen

Bewezen: blok C (commit 5a4f7ad9648752453504e05a3d54cbcbfcb0f9e7) Portal database verify 46756828689 geslaagd; blok D (79b6d94971ae0ee59c508efe11cb4525ebe6b287) Portal database verify 46757406153 geslaagd. De integrale browserroute gebruikt werkelijke CRM-veldnamen in de synthetische catalogus en geen kunstmatige objectbeschikbaarheid of toestemmings-UUID. De actuele bronmetadata, bronversie en digest van de beoordeelde kopie worden gecontroleerd bij selectie, publicatie, bestandstoegang en brochure. Dit is geen bewijs van een echte opslagprovider of saneringsproces; documentmetadata zonder betrouwbare wijzigingsversie en object-store overwrites op dezelfde sleutel vereisen een afzonderlijke strategie.

Blok E (nog te verifiëren): `action-transaction-cutover.sql` (a372a734c009790b52337dca5292a4166226c84b) houdt bij interesse, bezichtiging, bod en objectakkoord de publicatierevisie vast met een beperkte row lock. Dezelfde bestaande account-/juridische advisory lock en objecttoestemmingslock worden in vaste volgorde gebruikt. Accountovergangen via de inbox gebruiken dezelfde accountlock. De bestaande request-ID, payloadconflict-, pipeline-, audit- en taakcontroles blijven ongewijzigd. De row-lockhelper heeft geen uitvoerrecht voor externe workers; alleen bestaande interne executors kunnen deze gebruiken.

`portal-server/test-action-concurrency.mjs` (6457b5fa6aa9a81d87138414a440822ddb9ffac6) test twee concurrerende transacties en controleert met pg_blocking_pids dat de tweede daadwerkelijk wacht. Een lopende synthetische interesse en NDA houdt de contactblokkade tegen tot einde transactie; beide transacties worden teruggedraaid. Een gecommitteerde publicatiepauze moet een reeds wachtende NDA-bevestiging afwijzen; expliciete herpublicatie laat de volgende browseracceptatie starten zonder geaccepteerd objectakkoord. Geen nieuwe database-login, cloudresource of actieve CRM-mutatie. De test is aangesloten vóór de bestaande V1 HTTP/Chromium-acceptatie (7dd63643052644cbda3aba63831f957b4256aa03).

**Grenzen:** het gedeelde slot is bewust grofmazig in deze lokale rehearsal. Verifieer lock-wachttijd, contention, timeouts en deadlocks bij grotere belasting voor vrijgave. Directe CRM-edits, opslagwijzigingen, DBA-mutaties, directe intrekking van juridische records buiten de bestaande commandoroutes, externe providerlogout en tijdsgrenzen worden hierdoor niet automatisch geserialiseerd. Transacties toetsen actuele rechten opnieuw, maar dit is geen volledige serializable/distributed atomicity-garantie. Een afzonderlijke gelijktijdige dubbele-bodtest met twee gecommitteerde inzendingen is nog open; eerdere idempotency- en payloadconflicttests blijven behouden. Geen formele productiemigratie of juridische vrijgave.

## Blok F — gedeelde aanvraagbegrenzing en operationele grenzen

Blok E: database- en Chromium-verificatie 46758319321 geslaagd op 67a16698dadcdc59d66048673d2b20fe2be08487; algemene Verify was bij de vervolgcontrole nog niet bevestigd. Geen live CRM-mutatie.

Nieuw: connectRateLimit.ts (bb57fc3f7cd22876a1f65cadea66d17bb4bde6ae) is een server-only adapter voor de bestaande allowRequest-poort. De adapter ontvangt uitsluitend een door de toekomstige hostinglaag betrouwbaar bepaalde, pseudonieme ingress-sleutel (64 hextekens), nooit een willekeurige browserheader, e-mailadres of token. De adapter gebruikt één vaste geparameteriseerde query en geeft alleen true terug bij een eenduidige positieve databaserespons; ontbrekende context, ongeldige origin, uitval en ongeldige respons weigeren toegang. Geen in-memory fallback.

De lokale SQL-rehearsal request-budget.sql bevat afzonderlijke NOLOGIN-rollen, één atomair gedeeld budget per oppervlak/minuut en een clientbudget. De bovengrenzen zijn **voorlopige testinstellingen**, geen afgesproken operationele limieten: CRM 600/120, portaal 300/90, verkoper 60/12 per minuut (totaal/client). Een geblokkeerde client verbruikt wel een globale poging; daardoor is globale uitputting door één client mogelijk. Voor vrijgave moeten fairness, piekbelasting, gedeelde netwerken, botverkeer, grensovergangen, cleanup bij inactiviteit, sleutelrotatie en statuscodes worden beoordeeld. De eerste geaccepteerde globale poging per minuut verwijdert gegevens ouder dan tien minuten voor dat oppervlak; dit is geen gegarandeerde bewaartermijn zonder traffic. De worker krijgt alleen EXECUTE, geen tabelrechten. Geen nieuwe login of cloudservice.

Unit- en SQL-tests toegevoegd; CI moet nog bevestigen. De daadwerkelijke ingress-identiteit, fysieke verbinding van de afzonderlijke rol, echte auth-provider en integratie met de bestaande hostinglaag zijn niet gerealiseerd. Bestaande magic-linkflow blijft behouden. Rate budget is niet automatisch aan live verkeer gekoppeld. Geen formele productiemigratie of kostenbesluit.

## Ontwerpinspiratie — objectdataroom (door gebruiker aangeleverde screenshots)

Niet kopiëren: eigen Bito Connect vormgeving, terminologie en juridische teksten behouden. Het bekeken RD Vastgoed-voorbeeld toont e-mailverificatie met een zescijferige code, objectgebonden vertrouwelijkheid, kerncijfers, brochure, contact/actie, foto-overzicht en gegroepeerde dossiers. Dit is inspiratie, geen opdracht om hun toegang of documenten over te nemen. Funda en beleggingspanden.nl zijn door gebruiker als bekende referenties genoemd, niet nader onderzocht.

V1-ontwerpprincipes: duidelijke eerste actie; herkenbare hoofdfoto en kerncijfers; zichtbare brochure en geordende vrijgegeven documenten; bestaande interesse-, bezichtiging- en biedacties toegankelijk houden; eventueel een vervolgstap voor zoekprofiel. Geen automatische vrijgave van CRM-bestanden of intern IM. Accountgoedkeuring, relatie/contactbevoegdheid, versiegebonden NDA/fee en bewijs blijven vereist. Geen nieuwe authenticatiemethode of juridische inhoud zonder afzonderlijke beoordeling. Een toegangscode is een mogelijke latere UX-optie, niet een bevestigde vervanging van magic links. Een objectdataroom binnen het besloten account kan in een volgende UI-acceptatie worden beoordeeld zonder de commerciële kern van V1 opnieuw te ontwerpen.
