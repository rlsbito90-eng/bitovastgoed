# Bito Connect V1 — migratiekandidaten (review-only)

Geen bestanden in supabase/migrations, geen actieve of BAG-shadow database benaderd, geen nieuwe cloudresources. Deze bestanden zijn alleen SQL-fragmenten voor een gecontroleerde transactie; geen uitvoerbare productie-uitrol. Bron: bestaande lokale concepten, geteste cutovers en de CRM-broncontractcontrole van 29 november 2026. De werkelijke catalogus moet nog geautoriseerd opnieuw worden gecontroleerd.

| Volgorde | Inhoud | Status |
|---|---|---|
| 01 | Private schema, instellingen, accounts en toegangshistorie | Kandidaat opgesteld |
| 02 | Verkopersbewijs, mandaat, publicatie en ontvangers | Kandidaat opgesteld |
| 03 | Juridische versies, onboarding, bewijs en contactcontrole | Kandidaat opgesteld |
| 04 | Media, bronbindings, brochures en publicatieconfiguratie | Kandidaat opgesteld |
| 05 | Interesses, bezichtigingen, biedingen, mandaatworkflow en CRM-opvolging | Schema-kandidaat opgesteld |
| 06 | Runtime-ondersteuning: budgetten en voorkeuren; functie-/rechtenreconciliatie | Tabellen opgesteld; functies en grants open |

01/02 worden in bestaande CI vóór de historische fixturefundering aangemaakt, gecontroleerd en volledig teruggedraaid. Geen test-issuer, testrollen, kunstmatige CRM-velden, live instellingen of runtimefuncties in deze twee kandidaten. De enige initiële rij is een uitgeschakelde instelling zonder externe issuer. Alle private tabellen hebben RLS en geen browser/service_role grants. Nieuwe referenties: publicatieversie verwijst naar exact seller_permission ID; mandaat heeft samengestelde FK naar dezelfde toestemming, object en partij. Same-object binding van publicatie en toestemming blijft een runtime-releasevoorwaarde. Mandaatstart vereist einddatum; intrekking vereist reden. Dit zijn technische kandidaatkeuzes, geen juridische vrijgave. Tests nog te bevestigen.

Voor definitieve migratie: behoud de laatste geteste functieversie, niet blind alle historische fixturebestanden samenvoegen. Gebruik de catalogus-inventaris uit de nieuwste geslaagde CI; traceer iedere worker, function owner, grant, RLS en afhankelijkheid. Herleid CRM-kolommen en types (incl. enum, FK, delete behavior), controleer bestaande CRM-consumenten en security advisors. Verwijder fixturevelden en legacy routes alleen op basis van expliciete afhankelijkheden. Retentie/deletion semantics van historische accounts, legal evidence, toestemming en CRM-relaties zijn nog niet overeengekomen. RESTRICT is voorlopig; beoordeel gevolgen voor bestaande verwijderprocessen. Geen runtime-rol of credential aanmaken vóór afzonderlijke review. Configuratie en activering uitsluitend na expliciete goedkeuring. Alle kandidaten moeten eerst op een verse schema-realistische omgeving worden getest.

Kandidaten 03/04 voegen 27 private tabellen toe, samen met 01/02 in totaal 37. De bewijsstructuur neemt de latere revisie- en vervangingsvelden mee; de publicatie-eventconstraint bevat opslaan_media. De bestaande voorbereide bytea-opslag is alleen een reviewkandidaat; fysieke opslagkeuze, veilige ingest, betrouwbaar bronversiebeheer en runtime-immutability blijven open. Geen juridische documenten, activeringen, media of jobs worden vooraf aangemaakt. De rollbackrehearsal controleert alle 37 tabellen op RLS en afwezigheid van browserrechten, plus hashvalidatie en typebeperkingen. Nog geen integrale runtime-migratie of actuele CRM-catalogusvergelijking. CI moet dit bevestigen.

Kandidaten 05/06 voegen negen private tabellen toe, totaal 46. Bestaande object_pipeline en taken zijn FK-doelen, geen nieuwe CRM-tabellen; bid_receipts blijft een afzonderlijk idempotencybewijs, geen tweede biedboek. Geen nieuwe public-schema-DDL of runtime-grants in de kandidaatbestanden. Een minimale taken-FK-fixture bestaat uitsluitend binnen de rollbacktest. De nieuwe catalogusvergelijking exporteert de 46 kandidaat-tabellen vóór rollback, vergelijkt kolomnamen, types en nullability met de uiteindelijke geteste catalogus, en inventariseert alle runtimefuncties met fixture-afhankelijkheden, eigenaars en uitvoerrechten. Het resultaat is een metadata-reviewartifact, geen automatisch gegenereerde migratie en geen bewijs van semantische gelijkheid, constraint-, trigger- of volledige dependency-pariteit. Een geslaagde CI-run bevestigt de rehearsal en de rapportgeneratie, niet de vrijgave. De echte CRM-catalogus, runtimefuncties, minimale grants, verwijdersemantiek en integrale migratierehearsal blijven releaseblok 2. Geen loginrollen of credentials aangemaakt. Geen maildispatch of externe service geconfigureerd.

## Gecontroleerd catalogusrapport en eerste runtime-reconciliatie

CI 46766676954 (commit 4f8746cb81b699357138c502977e97c02567b93d) database en Chromium geslaagd. Artifact 15549433076 daadwerkelijk geopend: 46 kandidaat-tabellen tegenover 48 rehearsal-tabellen, 117 functies, vier kolom-/tabelverschillen: settings.external_issuer versus settings.test_issuer; agreement_policies en agreement_acceptances uitsluitend in rehearsal. 26 functies bevatten een fixturekolom/issuer-verwijzing, waarvan twee ook fixture-rolverwijzingen. Geen browserExecute-flags voor anon/authenticated/service_role; geen afwijkende definer search_path of privileged-definer-owner flags. Deze inventaris bewijst geen volledige functionele of ACL-pariteit, en 117 functies hoeven niet allemaal in de eerste release te blijven.

06-versioned-gates.sql bevat acht vervangingskandidaten: eligible_offers_internal, runtime_offers, runtime_locked_offers, runtime_v1_offer_page, runtime_v1_locked_page, runtime_live_access, agreement_status en pin_release_agreements. Geen legacy akkoordfallback of test_issuer in deze acht voorstellen. De rollbackrehearsal behoudt bestaande functie-eigenaars/ACLs, gebruikt uitsluitend de synthetische issuer in de extra settingskolom en toetst een geldig versiegebonden akkoord, ontbrekende versiepin ondanks oude waiver en ontbrekende issuer. De nieuwe release-trigger weigert ontbreken beoordeelde configuratie; afzonderlijke positieve/negatieve triggertest nog open. Overige legacy functies, triggerdependencies, de twee oude tabellen en alle andere fixture-issuerverwijzingen worden niet verwijderd in deze ronde. Een verse installatie vereist nog een afzonderlijk beoordeelde aanmaakvolgorde en owners/grants; de acht replacements zijn niet zelfstandig uitvoerbare migraties. Nieuwe CI nog te bevestigen.

## Configured issuer reconciliation — 06c

CI 46767414678 on d58536fcc7b34bfce73af407e34f4155914562e4: database/Chromium success, including 06b's eight-function rehearsal. 06-account-issuer.sql adds eighteen replacement candidates selected from the latest relevant rehearsal definitions. Only the issuer setting reference is changed; the existing actor checks, account revision checks, legal-source checks and contact controls are retained. The combined rollback test now checks all 26 function identities and existing owners/ACLs; sets the obsolete fixture issuer to null, tests current inbox/account/contact scope, denial when the configured issuer is absent, restoration and suspension via contact control. No role creation, new login, service connection, CRM write outside the disposable fixture, or production setting.

Of the 26 functions flagged for fixture fields/issuer in the previously inspected final catalog, 24 are now addressed in candidate definitions (six in 06b, eighteen in 06c). The other two replacements in 06b remove legacy agreement fallback. The remaining two flagged functions, invite_contact_valid and runtime_internal_publication, still use synthetic source flags; the latter also uses old labels. Their migration must use actual CRM source columns and explicit seller/contact semantics, with separate minimal-grant review. Other synthetic labels and legacy dependencies may not be captured by the existing lexical inventory; do not treat 24/26 as completion of all 117 functions. Fresh creation order, role design, actual CRM catalog and full isolated migration remain open. New combined CI is not yet confirmed.

## Actual CRM recipient and seller-contact sources — 06d

CI 46768529399 and general Verify 46768529376 succeeded on 48536f71946c60e5d9c2253e144d63a3f54b3bdb. The downloaded catalog artifact 15549274063 was inspected: 46 candidate tables, 48 rehearsal tables, 117 functions, the same four structural differences and 26 flagged functions. 06-crm-recipient-sources.sql replaces the last two flagged functions (invite_contact_valid and runtime_internal_publication) plus runtime_mandate_invites, whose old label projection also needed reconciliation. Internal recipient eligibility now uses actual bedrijfsnaam and the current legal-source/account gate with the normalized CRM email, not provider proof; actual external access still requires the separate verified session and identity checks. Seller contact eligibility requires current object party membership, nondeleted relationship, actual bedrijfsnaam/naam and matching CRM email. Investor contact blocking is not interpreted as seller mandate revocation. Manual seller authority review remains mandatory. This separation is a conservative candidate decision, subject to commercial/legal review.

The rollback test now checks 29 function identities, preserves their owners and ACLs after explicit additional narrow rehearsal grants (CRM name/email fields, account issuer/subject fields and the existing live-access helper for the publication executor), and tests current recipient options despite obsolete fixture flags, seller-contact membership/email/name, deleted seller exclusion and exclusion of suspended accounts. No new roles, login credentials, cloud resources, real invitation or email. The post-replacement catalog check requires zero references to the original seven flagged fixture-field patterns across the entire private schema; a separate metadata artifact runtime-candidate-review.json records remaining legacy agreement table references. This is a lexical check only, not proof of complete dependency parity. Historical label projections in other functions, legacy helpers and old tables, exact fresh-install grant plan, current CRM catalog, trigger and constraint parity, and a complete fresh migration rehearsal remain open. No legacy tables or legal records removed. CI for this combined change not yet confirmed.

## Versioned object history and legacy retirement — 06e/06f

Database/Chromium CI 46806432423 on 2c0567065399d5f409108b01bebfe7d961a7f7b4 passed. The downloaded artifact 15568168365, runtime-candidate-review.json, confirms 29 replacements, zero flagged fixture-source references and four remaining direct legacy table references: accept_agreement, agreement_terms, configure_agreement_policy and runtime_agreement_history. The new candidates replace the object history with a terms_evidence/terms_versions projection and replace the three old entry points with explicit 42501 denial. Retain the old signatures only for reconciliation; never translate historical old acceptances into new legal evidence. No legacy tables or records dropped, and the historical test chain still executes unchanged outside the rollback.

Object history is scoped by existing internal actor, object and optional relation. The returned revision is explicitly labeled as a legal terms version rather than a publication revision. A current pin only indicates selection for the current release, not valid access, valid consent or an obligation to buy. Evidence withdrawal is separately shown. Exact accepted text and hash retained. UI and strict response contract support the new metadata while the historical fixture response remains readable. Narrow read-only evidence/terms/pin/withdrawal grants and RLS policies are tested solely inside rollback. Combined rehearsal now checks 33 replacement identities and preserved ACLs after explicit grants; tests current versioned proof and exact hash, rejects other object/relation scope and retired entry points, and requires zero direct legacy-table references in function bodies. These are lexical checks, not a complete dependency graph. No complete fresh installation or integrated browser flow with all candidate replacements persisted has yet been proven. Actual CRM catalog, legacy grant/policy and trigger dependencies, final creation order, remaining old label projections, performance and approval of retention are open. New CI not yet confirmed. No new resources or production changes.

## Creation order and permission inventory — 06g

The rollback rehearsal now temporarily renames the two legacy agreement tables and tests pausing/releasing the synthetic publication with the strict versioned release trigger, unchanged NDA version, existing legal evidence, current mandate and current offer eligibility. It restores the table names before the old-policy negative test; the complete transaction rolls back. The test does not delete legal records, change real schema or prove absence of OID-bound dependencies. A separate metadata report runtime-dependencies.json describes pg_depend edges, private table ACLs, explicit CRM/private column ACLs, function owners and execution grants, and non-internal triggers after candidate replacements and narrow rehearsal grants. It is not complete procedural dependency analysis (PL/pgSQL and dynamic SQL are not fully represented), and the report is not an executable grant script.

Proposed fresh-install sequence (review-only; no execution against any existing project):
1. Verify actual CRM prerequisite types, columns, FK targets, existing grants, RLS and deletion behavior through separately authorized catalog review.
2. Install private schema and candidate tables 01–06 in dependency order, disabled and without live identity configuration.
3. Review non-login owners and worker separation based on the candidate inventory. No inherited browser/public grants; do not copy fixture roles or service credentials. Confirm required CRM column rights and RLS policies before authorizing any role setup.
4. Create reviewed leaf helpers, then dependent domain functions, then HTTP entry points and triggers; resolve recorded catalog dependencies plus separately reviewed procedural references. Keep old compatibility functions denied or exclude them only after callers are confirmed absent. No automatic migration from legacy evidence.
5. Apply exact reviewed grants and policies; verify denied browser access, worker boundaries, function owners/search_path, and initial disabled state. Then run a fresh isolated end-to-end migration rehearsal and recovery exercise before operational activation.

Remaining: actual CRM catalog review, exact fresh-install SQL and role matrix, unresolved historical label/dependency checks, fresh end-to-end rehearsal, infrastructure and formal approval. No new role, credential, service or production resource created. New test results not yet confirmed.

## Fresh installation: first validation guards — 07a

Database/Chromium run 46808397101 on 61b6eaa8c2b2d134e1c2056d503cda514d0f708b succeeded after correcting the JSON item projection in the republication assertion. Downloaded artifact 15568943346 was inspected: 33 candidate replacements, zero flagged source references, zero direct legacy agreement table references in function bodies; 117 functions, 10 non-internal triggers (including the old snapshot_acceptance_party on agreement_acceptances), 570 table ACL entries, 347 column ACL entries and 1494 catalog dependency edges. These counts include owners, historical fixture objects and grants and are not counts of required production rights.

07a-fresh-guards.sql installs the first three guards after 01–06 in the existing fresh-schema rollback rehearsal, before the historical fixture is loaded. It uses invoker semantics, explicitly revokes client EXECUTE, and creates no roles or runtime grants. Positive and negative tests cover correct vs mismatched legal-version pins, account approval with vs without the corresponding registration evidence binding, and replacement evidence with vs without a predecessor withdrawal. The two old tables are absent, all settings stay disabled, and the complete rehearsal rolls back. The synthetic rows are only fixture inputs; this does not demonstrate a real registration/approval workflow. The invoker choice is deliberate for an isolated owner-only smoke test, not a final worker permission design. Remaining fresh-install guards, function dependencies, owners and least-privilege rights, actual CRM source compatibility, complete runtime and E2E migration test remain open. No new resource, role, credential, live legal activation or production change. New CI pending confirmation.

## Fresh installation: media, evidence and seller authority — 07b/07c

On a9fa5e3bf6dc2c65c45d99826553cc556c4ca8f3 all three relevant workflows passed: database/Chromium 46810358969, Verify 46810358947, CRM UX 46810358949. The fresh-schema rollback now covers six invoker triggers, including legal-party snapshots from current CRM names, denial for blocked contacts, stale source-bound media denial without partial release effects and the brochure enqueue/pause lifecycle. No legacy agreement tables in the fresh schema. These are owner-only structural tests, not runtime worker authorization or actual file ingestion.

07c-fresh-mandate-guards.sql adds the existing reviewed CRM availability, seller permission, mandate pin and active-release helper definitions as invoker-only functions, plus the seventh fresh trigger. The smoke test adds actual-shaped CRM object fields solely inside the synthetic rollback; tests rejected release when photo permission is absent, exact 45-day first-release interval in Europe/Amsterdam, unchanged dates on a new publication revision, denial when seller membership disappears or consent is revoked, and no new release after withdrawal. Only the local synthetic consent input is changed for the positive case. Platform settings remain disabled. No new role, runtime grant, production migration, real seller record or external service. New CI still needs to confirm 07c.

Fresh structural installation is deliberately staged: the older synthetic publication version was created before the guards and the mandate tests use new versions. This is not yet a complete positive fresh publication workflow with the strict legal-release trigger, all runtime functions, restricted worker rights and actual CRM compatibility. No automatic transfer of the test roles or historical legal data. The six release packages remain open pending the previously documented acceptance and explicit release decisions.

## Fresh installation: strict legal release — 07d

Baseline 07c, d52d5ab85cda3eba6e59ff4f00cf330221cdb7e8: database/Chromium 46822533329, Verify 46822532600 and CRM UX 46822532738 all succeeded. The fresh mandate guard is therefore locally verified.

07d-fresh-legal-release-guards.sql adds five existing reviewed functions as invoker-only definitions and installs the eighth fresh trigger, strict pin_release_agreements. The rollback test creates a separate synthetic object and publication, seeds synthetic reviewed templates and config inputs, and checks missing review, missing platform activation, atomic rollback of failed release, exact NDA/fee/mandate pins, unchanged legal versions on republication and a changed fee requiring a reviewed config and new fee version while preserving NDA. No operational legal content is approved, no real account or provider is configured, and no new roles or worker grants are added. The direct inserts are fixture preparation, not a demonstration of the template-admin or publication HTTP workflows. This is a staged fresh-schema owner-only rehearsal, not proof of a complete fresh restricted-worker installation. CI for 07d is pending. Actual CRM catalog, role/ACL design, remaining runtime helpers and full migration/HTTP acceptance remain release gates. No production changes.

## Fresh installation: larger account, legal gate and offer runtime block — 07e

07d CI 46835425307 on 192da4dac81b32a7fe44626e296377df7306c330 stopped in the new synthetic legal-release test: ambiguous SQL column kind versus local variable kind. The test query is now qualified with the table alias. No application authorization was relaxed.

07e-fresh-account-offer-runtime.sql installs nineteen dependency-ordered existing reviewed functions in the fresh owner-only rollback schema: legal source normalization, contact membership, live account access, offer eligibility, current proof, versioned agreement decision, locked/open offers, platform and object/fee terms, source-bound media manifest, media bytes, brochure and V1 detail/list/artifact wrappers. All use invoker semantics, explicit revocation of browser execute rights and no role setup. The fresh test completes synthetic CRM source fields and synthetic approval snapshot inputs, temporarily enables the synthetic issuer exclusively inside rollback, then exercises disabled default, current verified-party/email matching, locked offer without NDA, wrong hash denial, correct NDA proof, independent fee gate, fee acceptance, brochure version and missing media scope, changed CRM name denial and blocked contact denial. The settings are explicitly reset before rollback. No actual provider, credentials, legal document approval, media ingestion or mail dispatch.

This is a larger coherent structural/runtime rehearsal; it does not demonstrate worker privilege separation, real session verification, complete account approval workflow, committed fresh end-to-end migration or CRM interest/viewing/bid writes. Those transactional functions need their existing CRM column/constraint and lock contracts reviewed separately. Exact latest CI is pending; do not mark release block 2 complete until the full required migration and source review passes. No changes to either active or shadow CRM project and no deployment.

## 2 december 2026 — gecontroleerd 07e-checkpoint en integratiegrens

PR #656 head a9aba0bac8ec47cfc7a9a6cce8cf3c01d2ed9cac: Verify 46836084590, Portal database verify 46836084533 en CRM kandidaten UX-releasecontrole 46836084564 geslaagd; CRM prioriteit en ondernemingen 46836084580 overgeslagen. Dit bevestigt de bestaande lokale CI op deze commit, niet een werkelijke provider- of productiemigratie. De branch is draft en niet gemerged; vercel.json schakelt automatische deployment voor deze branch uit (providerstatus niet opnieuw bevestigd).

Main bevat drie nog niet geïntegreerde commits met zeven gewijzigde paden: src/lib/demo/offlineSupabase.ts, src/lib/maps.ts, src/lib/objecten/commercieelOverzicht.ts, src/pages/ObjectDetailPage.tsx, src/pages/ObjectenPage.tsx, src/test/commercieelObjectenOverzicht.test.ts en src/test/ui/offlinePreview.test.ts. Bij integratie deze wijzigingen behouden en expliciet de relevante CRM-regressies plus portal-CI uitvoeren op de gecombineerde commit. GitHub meldt mergeable; dit is geen testbewijs. Geen merge uitgevoerd.

Volgende technische stap: fresh-schema transactionele actieruntime (interesse, bezichtiging, bod en akkoord), expliciete CRM-writecontracten en idempotency/lock-tests, gevolgd door minimale workerrechten en geïntegreerde fresh-install rehearsal. Geen promotie van owner-only smoke tests naar operationele grants. Werkelijke catalogus, infrastructuur en juridische vrijgave blijven open. Geen actieve database, cloudresource of productie gewijzigd.

## 2 december 2026 — transactionele runtime, rechtenrehearsal en CRM-integratie

De actuele fresh-schema rehearsal gebruikt onderstaande expliciete volgorde (geen operationele migratie):

- `../migration-candidates/01-private-foundation.sql`
- `../migration-candidates/02-publication-authority.sql`
- `../migration-candidates/03-legal-evidence.sql`
- `../migration-candidates/04-publication-media.sql`
- `../migration-candidates/05-commercial-transactions.sql`
- `../migration-candidates/06-runtime-support.sql`
- `../migration-candidates/07a-fresh-guards.sql`
- `../migration-candidates/07b-fresh-media-evidence-guards.sql`
- `../migration-candidates/07c-fresh-mandate-guards.sql`
- `../migration-candidates/07d-fresh-legal-release-guards.sql`
- `../migration-candidates/07e-fresh-account-offer-runtime.sql`
- `../migration-candidates/07f-fresh-terms-transaction.sql`
- `../migration-candidates/07g-fresh-commercial-runtime.sql`
- `../migration-candidates/07h-fresh-followup.sql`
- `assert-fresh-followup-rights.sql`
- `assert-fresh-action-rights.sql`
- `assert-fresh-read-terms-rights.sql`

07f vervangt de objectvoorwaardenfunctie van 07e door de transactionele variant; 07g voegt commerciële runtime en 07h opvolging toe. De drie rechtenrehearsals blijven afzonderlijke testbestanden: NOLOGIN, geen BYPASSRLS, geen operationele credentials. De gecontroleerde runtime_v1_terms-ingang is voorlopig uitsluitend in de disposable test opgenomen; geen directe grant op oude juridische helpers aan ingress. Positieve replay van reeds geregistreerd bewijs is geen bewijs van nieuwe bewijsinsert onder de beperkte rol. Afzonderlijke onboarding-, interne publicatie-, mail-, brochureworker- en beheerrechten blijven te reconciliëren. Geen kopie van testrollen naar productie.

CI 46932688744 op c1a806808f2096dd4c4c0ff02716ecdc6d1259e5: Verify en portal-database geslaagd, inclusief restricted bid write/replay, stale revision, follow-up en directe toegang. De eerdere fout 46931925373 was een RLS SELECT FOR UPDATE op een bestaande kandidaat; de reparatie laat de NOLOGIN uitvoerder de kandidaat vergrendelen en behoudt kolomgrants en WITH CHECK. Dit is geen goedkeuring van de uiteindelijke operationele policy. Chromium niet uitgevoerd in deze handmatige Verify-run.

CRM-integratie: zeven bestanden uit main overgenomen in de ontwikkelbranch; ObjectDetailPage.tsx via twee gerichte navigatiewijzigingen met behoud van de Connect-integratie. Laatste integratiecommit bbf25b272948feddb1848c02aa932f371052f065. Geen Git merge van main uitgevoerd; de inhoudelijke synchronisatie is geen wijziging van de branch ancestry. Nieuwe gecombineerde CI en visuele acceptatie vereist. De aanvullende read/terms-rehearsal is opgenomen op a958dea4d5731d44daa24b8c83834e4191cbc44c; nog niet getest. De migratievolgorde is geconsolideerd als review-inventaris, niet als formele uitvoerbare productiemigratie. Werkelijke catalogus, provider, operationele serverrollen en juridische vrijgave blijven NO-GO.


## 2 december 2026 — brochure, intern publiceren en accountbeheer

Laatste bevestigde gecombineerde CI: run 46955006448, commit df16a84afd7172375f49f8054aeab5f1678171a9. Verify en portal-database geslaagd, inclusief restricted brochure worker en interne concept/actor/revisie/review-grenzen. De brochure-opslag heeft een geldige lease nodig. Dit is disposable SQL-bewijs, geen operationele worker of deployment. Chromium is geen onderdeel van de handmatige Verify-run.

De actuele integrale rehearsal-volgorde is:

- `../migration-candidates/01-private-foundation.sql`
- `../migration-candidates/02-publication-authority.sql`
- `../migration-candidates/03-legal-evidence.sql`
- `../migration-candidates/04-publication-media.sql`
- `../migration-candidates/05-commercial-transactions.sql`
- `../migration-candidates/06-runtime-support.sql`
- `../migration-candidates/07a-fresh-guards.sql`
- `../migration-candidates/07b-fresh-media-evidence-guards.sql`
- `../migration-candidates/07c-fresh-mandate-guards.sql`
- `../migration-candidates/07d-fresh-legal-release-guards.sql`
- `../migration-candidates/07e-fresh-account-offer-runtime.sql`
- `../migration-candidates/07f-fresh-terms-transaction.sql`
- `../migration-candidates/07g-fresh-commercial-runtime.sql`
- `../migration-candidates/07h-fresh-followup.sql`
- `../migration-candidates/07i-fresh-brochure-runtime.sql`
- `../migration-candidates/07j-fresh-publication-commands.sql`
- `../migration-candidates/07k-fresh-account-lifecycle.sql`
- `../migration-candidates/07l-fresh-account-approval.sql`
- `../migration-candidates/07m-fresh-account-corrections.sql`
- `assert-fresh-followup-rights.sql`
- `assert-fresh-action-rights.sql`
- `assert-fresh-read-terms-rights.sql`
- `assert-fresh-brochure-rights.sql`
- `assert-fresh-publication-rights.sql`
- `assert-fresh-account-rights.sql`

07k–07m voegen registratie, accountstatusovergangen, accountinbox, NDA-registratiebewijs, geverifieerde bron/goedkeuring, heractivatie, correcties en contactblokkade toe. De accountstatusovergang gebruikt hetzelfde transactieslot als beoordeling en juridische registratie. De NOLOGIN registratie- en accountbeheerrollen blijven uitsluitend in de test; verified actor/provider identity moeten bij operationele transportintegratie door de server worden vastgesteld. Testcases: verkeerde issuer, registratie replay, NDA replay, onbevoegde medewerker, verkeerde provider-email, goedkeuring, opschorting, heractivatie zonder nieuw juridisch bewijs, intrekking, stale revision, registratiecorrectie met behoud oude bewijs, contact blokkeren en deblokkeren zonder automatische toegang. De interne publicatie-rehearsal test daarnaast positieve herpublicatie via de beperkte uitvoerder met actuele beoordeelde juridische config, gelijkblijvende NDA/fee-versies en een nieuwe brochuretaak.

Alle toevoegingen na df16a84 vereisen een nieuwe gecombineerde CI. Niet promoveren naar een operationele migratie of echte provider/worker. Resterend: echte transport/ACL-reconciliatie inclusief registratiestatus, volledige interne publicatie- en juridische beheer-API, bronmedia en mail/machtigingen, mandaatadministratie, productieschema/catalogusreview, providerconfiguratie, volledige browseracceptatie en expliciete juridische en operationele vrijgave. Geen automatische productiepromotie.


## 2 december 2026 — runtime-support en juridische nieuwe-bewijstest

Bevestigde CI 46958070932 op 6a5414a92e3136227a5bddd596574fcc3b906298: Verify en portal-database geslaagd, inclusief restricted brochure worker, interne positieve herpublicatie en accountlifecycle met registratie, beoordeling, reactivatie en correctie/contactcontrole. Geen volledige Chromium-acceptatie of operationele provider/migratie uitgevoerd.

07n voegt accountstatus, aanvraagbudget, mailvoorkeuren, mailgeschiktheidspreview en exact-email juridische wrapper toe. De test houdt rate-, voorkeur- en mailpreview-uitvoerders afzonderlijk; caps zijn voorlopige tuningwaarden. Mailpreview verzendt niets, geen outbox, planner, scheduler of adres-export. Nieuwe statuspoort geeft alleen status en toegang op basis van contactlidmaatschap; volledige bron/email/legal access gates blijven bij de beschermde endpoints. Ruwe registratie-ID is niet toegankelijk via de uiteindelijke registration ingress. Locked-offer endpoint uitsluitend via verified ingress. De aanvullende lifecycle-test maakt nieuwe object-NDA en fee-bewijzen onder de beperkte juridische rol, niet enkel replay. Nieuwe CI vereist.

Integrale volgorde:

- `../migration-candidates/01-private-foundation.sql`
- `../migration-candidates/02-publication-authority.sql`
- `../migration-candidates/03-legal-evidence.sql`
- `../migration-candidates/04-publication-media.sql`
- `../migration-candidates/05-commercial-transactions.sql`
- `../migration-candidates/06-runtime-support.sql`
- `../migration-candidates/07a-fresh-guards.sql`
- `../migration-candidates/07b-fresh-media-evidence-guards.sql`
- `../migration-candidates/07c-fresh-mandate-guards.sql`
- `../migration-candidates/07d-fresh-legal-release-guards.sql`
- `../migration-candidates/07e-fresh-account-offer-runtime.sql`
- `../migration-candidates/07f-fresh-terms-transaction.sql`
- `../migration-candidates/07g-fresh-commercial-runtime.sql`
- `../migration-candidates/07h-fresh-followup.sql`
- `../migration-candidates/07i-fresh-brochure-runtime.sql`
- `../migration-candidates/07j-fresh-publication-commands.sql`
- `../migration-candidates/07k-fresh-account-lifecycle.sql`
- `../migration-candidates/07l-fresh-account-approval.sql`
- `../migration-candidates/07m-fresh-account-corrections.sql`
- `../migration-candidates/07n-fresh-runtime-support.sql`
- `assert-fresh-followup-rights.sql`
- `assert-fresh-action-rights.sql`
- `assert-fresh-read-terms-rights.sql`
- `assert-fresh-brochure-rights.sql`
- `assert-fresh-publication-rights.sql`
- `assert-fresh-support-rights.sql`
- `assert-fresh-account-rights.sql`

Geen operationele grants, echte mailverzending of productie-aanpassingen. Resterend: intern beheer van juridische templates en objectconfig, seller-mandate runtime, media-ingestie, echte transport/rollen en catalogus, operationele releasebeslissingen en browseracceptatie. De testport is nog geen operationele migratie.


## 2 december 2026 — juridische administratie

CI 46960194375 op 8f1ccc7adf30903fafc857d27d8fe96a32c38914: Verify en portal-database geslaagd, inclusief request budget, opt-in voorkeuren, mailpreview en nieuwe object-NDA/fee-bewijzen onder de beperkte rol. 07o-fresh-legal-admin.sql voegt zes bestaande gereviewde beheerfuncties toe; assert-fresh-legal-admin-rights.sql draait als laatste binnen de disposable rollback. Afzonderlijke NOLOGIN juridische uitvoerder en ingress, zonder browserrechten of commerciële writes. Test: medewerker geweigerd, conceptrevisie, review vereist, officiële release zonder impliciete activering, expliciete platformactivatie met exacte hash en replay, historie, objectconfig met 175 bp en beoordeelde selectie, stale revision, geen impliciete publicatie. Alle teksten synthetisch; geen operationele juridische vrijgave. Nieuwe gecombineerde CI vereist. Verkopersmandaat, media-ingestie, volledige interne transportintegratie en formele migraties blijven open.


## 2 december 2026 — verkopersmandaat en digitale toestemming

CI 46962435312 op 8f4185ffb92ca7569a0283d7852939f2e1d70305: Verify en portal-database geslaagd, inclusief restricted juridische administratie. 07p-fresh-mandate-runtime.sql volgt op 07o; assert-fresh-mandate-rights.sql volgt op assert-fresh-legal-admin-rights.sql in de disposable rollback. Bevat schriftelijke toestemming, mandaatregistratie en status, digitale uitnodiging/acceptatie, interne review, opzegging en timinghelper. Afzonderlijke NOLOGIN verkopers- en mandaatuitvoerders. Opzegging delegeert uitsluitend pauzeren naar bestaande publicatie-uitvoerder; geen breed publicatierecht. Test op ontvangen versus gecontroleerd, exacte hash, replay, gekoppelde partij/contact, 45 dagen/12 maanden, start bij eerste publicatie en intrekking. De timinghelper alleen is geen volledige implementatie van alternatieve startwijzen. Geen echte uitnodiging, juridische activering, operationele grants of migratie. Nieuwe CI vereist. Verlengingsvoorstellen en CRM-taken, media-inname, volledig intern transport en operationele migratie blijven open.


## 2 december 2026 — mandaatopvolging en media

CI 46964744781 op dcdfdb0a00a626015ae2c6362063ff861a7b118a: Verify en portal-database geslaagd, inclusief restricted digitale verkopersacceptatie, interne review en opzegging met gedelegeerde pauze. 07q en 07r volgen op 07p; mediarechtenrehearsal volgt op mandaatrechten. 07q porteert verlengingsvoorbereiding, taak-sweep en gereviewde mediaselectie met atomaire conceptbundel. 07r bevat een begrensde bronbeschrijving/opslagpoort voor een vertrouwde worker die de echte bron nog moet ophalen en saneren/valideren; byte-signaturen zijn geen volledige bestandsvalidatie. Afzonderlijke NOLOGIN taken- en media-uitvoerders, uitsluitend fixture grants. Tests: mandaatopvolging en voorstelreplay, annulering bij opzegging, bronsnapshot, MIME-signatuur, replay, gereviewde mediaselectie en rollback bij gewijzigde bron. Geen echte opslagdownload, verzending, planning, productiegrants of migratie. Nieuwe CI vereist. Verlengingsacceptatie/alternatieve initiële startwijzen en operationele transportintegratie blijven open; geen operationele vrijgave.


## 2 december 2026 — transportconsolidatie, gecontroleerde bronset

CI 46967474113 op 3afdc78b4df4972a375806b9ff8833f9562698d9: Verify en portal-database geslaagd, inclusief restricted mandaatworkflow met opvolging en media-preparatie, selectie en rollback. Deze CI heeft geen echte stagingprovider of opslagadapter benaderd.

Nieuwe wijzigingen:
- De echte brochuregenerator en jobworker dragen de claim-lease over aan de opslagpoort. De vierargumentenvariant bestaat uitsluitend voor de oude disposable CI-fixture. Niet-fixture opslag zonder geldige UUID-lease faalt voordat een verbinding wordt geopend.
- `portal-server/fresh-staging-db.mjs`: vaste, parametergebonden SQL per beoogde staginglogin voor status, aanbod, acties, voorkeuren, budget, terms en onboarding. Expliciete opt-in, twee onderscheiden allowlisted stagingprojecten, gereserveerde projecten uitgesloten, direct CRM DB-host, TLS-verificatie en role/session/database-check. Geen logins geprovisioneerd; declaratieve allowlist is geen onafhankelijk bewijs van projectisolatie.
- `freshTermsPorts.ts`: nieuwe optionele aansluiting in de bestaande staging-compositie, met actuele geverifieerde provider-email voor de object- en platformvoorwaarden, en afzonderlijke onboardingpoort. Historische receipt-adapter is hiermee niet gemigreerd.
- `scripts/portal/consolidate-fresh-candidates.mjs`: 24 fresh fragmenten in de exacte volgorde van de rollbackrehearsal, met individuele SHA-256 en samengestelde reviewbron. Vijf bestaande 06 replacement-only kandidaten expliciet uitgesloten. De reviewbron begint met een psql-stop, geen operationele migratie, geen credentials of operational grants. De bestaande rollbackrehearsal blijft de daadwerkelijke SQL-test.
- Verkopersbevoegdheid blijft onafhankelijk van een blokkade van investeerderstoegang; verkopersrol krijgt geen leesrecht op investor contact_access_events. Nieuwe fixture controleert akkoordacceptatie tijdens een tijdelijke investor-only blokkade.
- De nieuwe contracttests en manifestgeneratie zijn toegevoegd aan de bestaande Verify-run. Geen extra workflowtrigger of cloudresource.

Nog open vóór operationele vrijgave: productie/staging-catalogusvergelijking en werkelijke roltoewijzing, provider-/sessiepoort, receipts en overige interne transportpoorten, media-download en volledige bestandsvalidatie, definitieve verlengingsacceptatie en alternatieve mandaatstart, afspraak- en maildispatch-integratie voor zover nog niet operationeel, browseracceptatie en expliciete juridische en operationele release. Geen nieuwe V1-functionaliteit boven de bestaande scope. De nieuwe commits vereisen gecombineerde CI.


## 2 december 2026 — historische bewijzen, actuele toegang en gesloten CRM-kandidaten

CI 46970806935 op d24b6ac83c2eb1e6d31758c92a6d56217c1c9a4f: Verify en portal-database geslaagd, inclusief 24-fragmentenmanifest, nieuwe servercontracttests en volledige disposable SQL-rehearsal. Geen operationele stagingdatabase of volledige Chromium-acceptatie in deze handmatige Verify-run.

07s-fresh-history-runtime.sql is het 25e fragment. De bestaande versiebewijsprojectie omvat originele partij/contact-snapshots, registratiebeoordeling en eventuele bewijsvervanging. Eigen bewijs vereist actuele issuer/subject/email en account-/contactbinding; CRM-relatiehistorie is admin-only, objecthistorie admin/medewerker. Interne historie blijft beschikbaar na accountintrekking. Afzonderlijke NOLOGIN uitvoerders voor bewijslezing, interne historie en live access; test-ACLs alleen in disposable rollback. Nieuwe serverpoorten zijn expliciet opt-in binnen staging-compositie, zonder legacy fallback bij fouten.

07g gebruikt een afzonderlijke kandidaat-lockfunctie. De test-ACL voor fasewijzigingen beperkt UPDATE USING tot vroege actieve fases. De lock-uitvoerder mag wel bestaande gesloten kandidaten lezen en vergrendelen, niet muteren; een nieuw bod op een gesloten kandidaat levert herbeoordeling op, geen automatische heropening. Bewijs en nieuwe tests moeten nog door gecombineerde CI worden bevestigd.

Blokkades vóór operationele staging: echte gescheiden auth/CRM-doelen en credentials, sessie- en interne werkruimtepoorten, operationele ACL-/catalogusreconciliatie, fysieke media-inname/validatie, daadwerkelijke notificatieverzending en resterende mandaatvarianten. Geen live instellingen of externe resources aangemaakt. Geen productiepromotie.


## 2 december 2026 — interne transportpoorten

CI 46974846080 op 58dbc70: beide jobs geslaagd, inclusief 25-fragmentenmanifest en eigen/CRM-bewijshistorie. Automatische Verify op Connect-push ingesteld in be4589c; push-run 46975892368 aangemaakt, door concurrerende PR-run vervangen. Nieuwe serverpoorten voor inbox, correctie, verified-source beoordeling, heractivatie, contactcontrole, juridische administratie, mandaatuitnodiging en verkopersacceptatie gebruiken vaste SQL-opdrachten en afzonderlijke beoogde staginglogins. Beoordeling leest identiteit uit de beperkte databasepoort en herverifieert actuele provider-email; geen boolean legacy fallback. Geen operationele rollen, echte providers, verzending, opslag of productie. Volledige interne publicatiewerkruimte, sessieverbinding en operationele grants blijven open.


## 2 december 2026 — interne publicatiewerkruimte

07t is de 26e fresh kandidaat, gebaseerd op de actual-source workspace. Afzonderlijke object- en revisiescope, reviewed-config verplicht bij publicatie, actuele toestemming, CRM-mediabroncontrole, conceptbundel en gedelegeerd mandaatbeheer. Conceptvoorwaarden blijven niet-bindende draftdata; de officiële beoordeelde versie blijft releasebron. Rehearsal na media- en mandaatrollen: leeg/bestaand dossier, verkeerde bron rollback, standaardconcept, gehele save, stale revision, ontbrekende review/toestemming, actor en ingress. Nieuwe serverpoort gebruikt vaste workspacequery; geen provider-, opslag-, mail- of operationele databaseverbinding. Nieuwe CI vereist.
