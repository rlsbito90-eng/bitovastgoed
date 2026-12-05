# Bito Connect V1 — vrijgavebesluit en overdracht

**Besluit: NO-GO productie.** Laatste inhoudelijke ontwikkelcheckpoint: 70d461e0e663eca37b1fb8964b35bff7608febb1. De programmeerscope is bevroren. De lokale technische acceptatie is geslaagd; de operationele vrijgave is niet voltooid. Dit document vervangt eerdere statusregels in dit bestand. Geen toestemming voor een productiemigratie, merge, deployment, nieuw betaald cloudproject of echte verzending.

## 1. Laatste bewezen technische basis

PR #656, branch feat/investeerdersportal-fundering, main-base fe239577df5d05f9bffd06c3bfb9bd8acb6f4c0e bij verificatie; draft en niet gemerged. Branchdeployment is uitgeschakeld. Vier relevante workflows op bovenstaande inhoudelijke commit geslaagd:

| Controle | Bewijs |
|---|---|
| Algemene Verify | [47049350499](https://github.com/rlsbito90-eng/bitovastgoed/actions/runs/47049350499) |
| Database, Chromium, fysieke rollen en release-index | [47049350553](https://github.com/rlsbito90-eng/bitovastgoed/actions/runs/47049350553) |
| Echte lokale provider Auth/Storage | [47049350477](https://github.com/rlsbito90-eng/bitovastgoed/actions/runs/47049350477) |
| CRM kandidaten UX | [47049350521](https://github.com/rlsbito90-eng/bitovastgoed/actions/runs/47049350521) |

De overige prioriteit/ondernemingen-workflow is overgeslagen en wordt niet als geslaagd geteld. Bewijs betreft de exacte geteste checkout; documentatiewijzigingen en verdere inhoudelijke wijzigingen niet zonder meer als dezelfde releasecommit beschouwen.

[Reviewbundel A–F en catalogus](https://github.com/rlsbito90-eng/bitovastgoed/actions/runs/47049350553/artifacts/15691882110), [browserbeelden](https://github.com/rlsbito90-eng/bitovastgoed/actions/runs/47049350553/artifacts/15691767301), [synthetische voorbeeldbrochure](https://github.com/rlsbito90-eng/bitovastgoed/actions/runs/47049350553/artifacts/15692181695). Artefacten zijn onderhevig aan GitHub-retentie.

Bewezen in de wegwerpomgeving: 26 geordende kandidaatfragmenten met SHA-256, 22 fysieke transportrollen (17 HTTP en 5 workerrollen), 46 private tabellen, gescheiden databases, beperkte rechten, browserproeven, concurrente biedingen, kill switch, mediafixture, CRM-opvolging en native taakherinneringen. Echte lokale Supabase-sessies, logout, cross-user denial en private Storage zijn gecontroleerd. De laatste logs bevestigen ook de vier commerciële/import-actorchecks vóór writes, toegestane synthetische finalize/post/import, idempotency en audit. De synthetische nummeringstest en voorgestelde server-only notificatie-refresh zijn geslaagd.

De CRM-beveiligingscorrecties voor notificatie-refresh, nummering en commerciële/importprocessen zijn **reviewkandidaten in tests**, geen reeds ingevoerde CRM-patches. Deze specifieke fixtures gebruiken de gecontroleerde functiecode/kolomtypen; niet alle echte constraints, triggers en consumenten zijn gereproduceerd. De A–F bundel is nadrukkelijk review-only (geblokkeerd voor rechtstreekse uitvoering), geen formele productiemigratie. Geen echte mails of brieven, geen klantdata, geen productiewrites.

## 2. Acceptatiepoorten en afsluitcriteria

| Poort | Huidige stand | Nog concreet nodig | Eigenaar / uitvoerder |
|---|---|---|---|
| G1 | Technische ontwikkelbasis groen | Eigenaar bekijkt desktop/mobiel en voorbeeldbrochure; na laatste wijzigingen/main-reconciliatie CI op exacte releasecommit groen | Eigenaar + technisch |
| G2 | Read-only broncatalogus en A–F review afgerond | Volledige gescheiden schema-only CRM-replica met pariteit; formele versioned SQL en migratie-/herstelproef; delete/retentie | Bevoegde databaseoperator + technisch |
| G3 | Belangrijkste correcties synthetisch bewezen | Bestaande CRM-consumenten en alle relevante policies, RPC, Storage en triggers op volledige replica; expliciet goedgekeurde hardening; nieuwe security-inventaris en restore | Technisch |
| G4 | Echte lokale providerproef groen | Geïsoleerde gehoste CRM/auth-doelen, serverroute, TLS, minimale rechten en aantoonbare kosten binnen plafond | Eigenaar + technisch |
| G5 | Synthetische media en lokale private Storage bewezen | Werkelijke immutable bronbinding en onafhankelijk PDF/foto-validatiebewijs, intrekking en veilige download | Technisch |
| G6 | Juridische conceptbundel klaar | Compleet ingevulde en expliciet goedgekeurde versie 1: platform-/object-NDA, fee, mandaat, privacy en bewaartermijnen; exacte hashes | Eigenaar + juridisch adviseur |
| G7 | Pilotprotocol voorbereid, aanbodmail uit afgesproken | Uitvoering P01–P11 in veilige omgeving, eigenaaracceptatie, bewaking/workerplanning, aantoonbaar herstel en expliciet GO | Eigenaar + technisch |

Geen enkele open poort wordt door nieuwe synthetische CI alleen gesloten. De goedgekeurde voorbereiding is vastgelegd in [de operationele acceptatiebundel](v1-operationele-acceptatiebundel.md); die bevat juridische concepten en P01–P11. Oudere voortgang in dat document is historisch; deze tabel is leidend.

## 3. Werkelijke blokkade en uitvoerbare eerstvolgende stap

De actieve CRM-migratiehistorie bevat 183 geregistreerde versies; de repository 175 migratiebestanden. 119 exacte versie-/naamovereenkomsten, 54 naamovereenkomsten met andere tijdstempels, 10 uitsluitend in de DB-historie en 2 uitsluitend in de repository. Naamovereenkomst bewijst geen SQL-pariteit. Zie [reconciliatie](https://github.com/rlsbito90-eng/bitovastgoed/pull/656#issuecomment-7369048554).

Geen onbeheerde replay van alle repositorymigraties, geen migration repair, geen link/reset/restore op het bestaande CRM of BAG-shadow. Geen productie-DSN, wachtwoorden, tokens, cronsecrets of klantgegevens in GitHub/Chat/CI. Connector ondersteunt metadata-inspectie maar geen volledige veilige schema-export naar een gescheiden lokaal testdoel.

De eerstvolgende noodzakelijke uitvoeringsstap is een door de bevoegde operator gecontroleerde schema-only export van het **daadwerkelijke** CRM, op een eigen vertrouwde machine, gevolgd door lokale isolatie. Uitvoeringsvolgorde:

1. Verifieer de projectidentiteit in het dashboard (niet blind de repositoryconfig gebruiken); gebruik een bevoegde, read-only exportverbinding. Bewaar ruwe export uitsluitend lokaal met beperkte bestandsrechten. Geen database- of storage-rijen, auth-gebruikers, documenten, credentials, sequencewaarden of runtime-/secret-tabellen exporteren. Een volledige productiedump is niet nodig en niet toegestaan voor dit doel.
2. Beoordeel de schema-DDL vóór hergebruik: provider-managed auth/storage, extensions, rollen/owners, ACL/default ACL, RLS, views, enums, constraints, indexes, triggers, functies en afhankelijkheden. Functie-/viewdefinities en cronconfig kunnen alsnog gevoelige waarden bevatten: afzonderlijk controleren en niet delen of uitvoeren. Geplande jobs, webhooks, netwerkdispatch en productieverbindingen uitsluiten. Behoud veilige structuur/semantiek en documenteer iedere substitutie.
3. Maak twee afzonderlijke wegwerpdoelen op loopback (CRM en Auth); verifieer vóór restore dat de doelen leeg, lokaal en niet gekoppeld aan bestaande projecten zijn. Geen echte klanten of abonnementen. Reconcileer providerrollen gecontroleerd, niet door productiecredentials of CI-rollen over te nemen. Voer de geschoonde schema-only baseline uit en vergelijk types, kolommen, ACL, RLS, constraints, indexen, triggers en relevante functies met de broncatalogus.
4. Maak vervolgens formele A–F migraties en afzonderlijke CRM-hardeningkandidaten op basis van deze pariteit; koppel exacte hashes, prerequisites, rollback/forward-fix, bron-deletegedrag en herstelpad. Voer uit op de lokale replica, herhaal alle relevante CRM-consumenten en de 22 rollen, test rollback/restore en hercontroleer security. Bij ontbrekende pariteit of mogelijke externe side effects stoppen. Geen echte productie-aanroep.
5. Pas daarna G4–G7 uitvoeren op een aantoonbaar veilige omgeving. Geen livegang door een review-only bundel handmatig uit te voeren.

De gebruiker heeft €0 extra cloudabonnementskosten als harde grens aangegeven. Het bestaande Supabase-organisatieplan is Pro; CRM actief en BAG-shadow inactief. Een passende afzonderlijke gehoste oplossing binnen dat plafond is niet bewezen. Geen nieuw project, upgrade, betaalde branch of herstel BAG-shadow. Lokale tests brengen geen nieuw cloudabonnement mee; bestaande CI-verbruikskosten kunnen wel optreden. Bij ontbreken van een bewezen €0-hostingroute: stop vóór gehoste pilot. De kostenlimiet niet stilzwijgend versoepelen.

## 4. Owner-review en commerciële/juridische grenzen

Visuele review van de vastgelegde synthetische beelden en brochure kan nu plaatsvinden; dit is nog geen acceptatie van een live omgeving. Geen verzoek om elk technisch subonderdeel opnieuw te bevestigen.

Juridische documenten zijn concepten. Vul contractspartij, KvK, contact, bewaartermijnen, NDA-termijn, exclusiviteitstype, rechtsmiddelen en relevante privacy-/verwerkersgegevens in en laat de volledige teksten beoordelen. 45 dagen exclusiviteit vanaf daadwerkelijke eerste publicatie en 12 maanden nawerking zijn voorgestelde werkafspraken, niet reeds juridisch geactiveerde voorwaarden. Geen automatische fee-verplichting of acceptatie van concepttekst. Aanbodmail tijdens eerste pilot uit; noodzakelijke authenticatiemails alleen in de gecontroleerde mailketen. Geen echte uitnodigingen of verzending in de synthetische pilot.

## 5. Release- en herstelvolgorde (alleen na positieve poorten)

Bevries exacte goedgekeurde head/base; reconcileer main en voer CI opnieuw uit. Controleer herstelpunten van schema/opslag en hersteltest. Pas uitsluitend formeel beoordeelde migraties toe tijdens apart goedgekeurd releasevenster, met Connect uitgeschakeld. Verifieer bestaande CRM-functionaliteit. Configureer echte identiteit, ingress, aparte workercredentials, immutable storage, juridische versies en planning; externe toegang blijft gesloten. Voer gecontroleerde pilot uit en leg acceptatiebewijs vast. Open pas na expliciet GO externe toegang; geen automatische publicatie of verzending. Controleer CRM, accounts, publicaties, mail, dubbele transacties en 5xx.

Stop bij ongeautoriseerde toegang, onjuist akkoord of publicatie, inconsistente CRM-registratie, onverklaarde 5xx, verzending of credential-/targetmismatch. Sluit ingress, deactiveer Connect, stop workers, trek betreffende sessies in, behoud bewijs en transactionele historie. Leg incident en laatst bewezen release vast. Geen destructieve terugdraaiing of bewijsverwijdering; alleen beoordeelde forward fix of herstelstrategie. Heropen uitsluitend na nieuwe verificatie en expliciet GO.

## 6. Afsluitstatus blok 1

Technische ontwikkelbasis en reviewbundel zijn op de genoemde commit bewezen. **Blok 1 als operationeel vrijgaveblok blijft open en geblokkeerd.** Geen nieuwe generieke testuitbreidingen of herhaalde synthetische controles als vervanging voor de ontbrekende replica, definitieve migraties, hosting, onafhankelijke media-validatie, juridische goedkeuring en daadwerkelijke pilot. Het volgende uitvoeringswerk moet aantoonbaar een open poort sluiten. Herhaal niet alleen de reeds groene controles.

Geen extra cloudabonnement, geen productieaanpassing, geen merge of livegang.
