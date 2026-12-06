# Bito Connect V1 — gecombineerde CRM-praktijkacceptatie B

Status: voorbereid, niet geopend, geen productievrijgave. De eigenaar heeft de eerste twee controles al bevestigd op de vorige afgeschermde build. Herhaal die uitsluitend als preflight, niet als afzonderlijke acceptatieronde.

## Startvoorwaarden (technische uitvoerder)
- Exacte reviewed commit van PR 656; alle toepasselijke CI-workflows succesvol, inclusief compiled CRM login, account failure en logout.
- Alleen bestaande afgeschermde bito-connect-crm-preview, expliciete Preview-identiteit en exact synthetisch dossier; geen normale productie-CRM, echte relatiegegevens of echte e-mail.
- Bestaande closedCrmReadPaths, allowClosedCrmRead en verifyClosedCrmRead ongewijzigd. Geen schrijfacties, geen uitbreiding van fixture-UUIDs of cursors.
- Controleer vóór opening dat portal settings disabled zijn, publicatie gepauzeerd revisie 4, account opgeschort revisie 2, drie bewijsstukken en drie activiteiten aanwezig, nul login-enabled transportrollen en actieve transportsessies.
- Nieuwe afzonderlijk geautoriseerde, begrensde acceptatiewindow. Exacte tijdelijke rollen en geldigheid opnieuw verifiëren; geen automatische verlenging. Oude credential-bearing deployments mogen niet herbruikbaar zijn met geactiveerde credentials.
- Bereid sluiting vóór opening voor. Geen credentials in Git, chat of bewijs. Geen extra betaalde diensten.

## Eén gebruikersronde

| Nr | Scherm / actie | Verwachte uitkomst |
|---|---|---|
| 1 | Aanmelden bij afgeschermde CRM-preview | Normale CRM opent; eerder bevestigd |
| 2 | Objecten → synthetisch dossier → Publicatie | Publicatiebeheer zichtbaar; eerder bevestigd |
| 3 | Beheer → Bito Connect investeerdersaccounts → uitklappen → Portalaccounts laden → Opgeschort | Exact één synthetisch account met opgeschorte status, geen echte accounts |
| 4 | Synthetisch object → Publicatie → Verkopersmandaat | Gepauzeerd, versie 4; eerder gereviewd synthetisch mandaat zichtbaar; geen wijzigingen |
| 5 | Object → Publicatie → Commerciële reacties | Eerder geregistreerde interesse, bezichtiging en indicatief bod EUR 475.000; kandidaat-/opvolgverwijzing zichtbaar |
| 6 | Relaties → synthetische testinvesteerder → Bito Connect overeenkomsten → Historie laden | Juridische bevestigingen van deze relatie; drie akkoordtypen, geen andere relatiegegevens |
| 7 | Open een bewijs → Akkoordbewijs downloaden | Leesbare PDF, juiste fictieve partij, versie, bewijsnummer; geen echte juridische documenten |
| 8 | Gebruikersmenu → Uitloggen → beveiligde beheerpagina opnieuw openen | CRM-login vereist; geen zichtbare oude account- of dossiergegevens |

Routevolgorde: beheer (3), dossier (4–5), relatie (6–7), afmelden (8). Geen tussentijdse bevestiging, geen testbiedingen, geen publiceren, geen heractiveren of mail verzenden. Een ontbrekende read-only bronverwijzing wordt als beperking vastgelegd; de gesimuleerde normale CRM-bron bevat geen volledige taak-/biedingstabellen. Dit is geen bewijs dat productie-CRM-writes werken.

## Resultaat en afsluiting
- Registreer per controle geslaagd / niet geslaagd / niet uitgevoerd; screenshot optioneel, geen wachtwoorden of sessietokens.
- Stop onmiddellijk bij onverwachte echte data, schrijfactie of afwijkende identiteit.
- Herstel Preview-flags naar false, revoke tijdelijke LOGIN, beëindig tijdelijke transportsessies, verifieer in beide geïsoleerde databases nul actieve transportlogins/sessies.
- Controleer onveranderde publicatie, account, bewijzen, activiteiten en bieding; log uitsluitend niet-gevoelige resultaten.
- Houd productievrijgave apart: echte CRM-bronnen, juridische goedkeuring, migratie/rollback, dependency-audit, hosted media en workers blijven open.

## Huidig bewijs
A: gecombineerde synthetische hosted functionele acceptatie dd900b6 geslaagd. B: eerdere eigenaaracceptatie 2/8, stagingvenster gesloten. C: laatste vijf uitgevoerde workflows op 2852821 geslaagd, productiehost en definitieve securityacceptatie open. De nieuwe B-regressie op 626c0b9 wacht op CI. Zie hosted-preview-overdracht.md en media-production-release-gate.md. Geen hosted B-resultaten afleiden uit lokale of gesimuleerde tests.


## Geconsolideerde vrijgavecontrole — 4 december 2026

Dit actualiseert de historische bewijsregels hierboven; het verleent geen productievrijgave. Gecontroleerde PR-head ba9b9e4890a076b6097aa65bc484f3aa057e5e53, base fe239577df5d05f9bffd06c3bfb9bd8acb6f4c0e, CI-mergecheckout 66409f2ac0265374f7743a68885a17d35efcebc8. Run 47382488106; alle vijf uitgevoerde workflows geslaagd, één overgeslagen. De eerder openstaande compiled B-browserregressie is groen. Beide artefacten 15865725332 en 15864956586 opgehaald: alle 34 in de release-evidence-index opgenomen bestanden op bytegrootte en SHA-256 gecontroleerd, geen ontbrekende of afwijkende bestanden. De twee kandidaatmanifesten matchen bovendien de hashes in remediation-candidate-verification.json. Dit is integriteit van testbewijs, geen acceptatie van productie of inhoudelijke owner-review.

Werkelijke ontwikkelbranch audit: root runtime vier bevindingen (twee hoog, één gemiddeld, één laag; nul kritiek), root inclusief ontwikkelafhankelijkheden 24 (acht hoog, veertien gemiddeld, twee laag), portal-server runtime nul. Runtimebevindingen: @lovable.dev/mcp-js, @modelcontextprotocol/sdk, @hono/node-server en de geneste esbuild van Lovable/MCP. Gewone build laadt de legacy-plugin niet; bestaand actief MCP-endpoint en alle relevante ontwikkel-/buildrisico's nog afzonderlijk beoordelen. Niet stilzwijgend als geaccepteerd markeren. Extra 72 versiewijzigingen alleen reviewkandidaat, niet toegepast. Geen verdere automatische audit-updates zonder concrete noodzaak.

### Blokkade B: bevoegde beheerder, één begrensde handeling

Eigenaar heeft een nieuwe uitsluitend synthetische, read-only acceptatieronde gevraagd. De poging de tijdelijke credentials veilig over te dragen is door de beveiligingscontrole geweigerd. Geen nieuwe deployment gestart. Nacontrole: 0 LOGIN-rollen, 0 transportsessies, 0 enabled settings, alle 11 CRM-Preview-flags false; oude acceptatiedeadline verstreken. Geen omweg via andere tooling of oude credentials. Geen secrets, hashes van wachtwoorden, DSN's of tokens in chat, Git, screenshots of CI.

Bevoegde operator moet in eigen vertrouwde beheeromgeving uitsluitend de bestaande geïsoleerde CRM-testdatabase en bito-connect-crm-preview gebruiken. Controleer eerst projectidentiteiten, exacte fixture en gesloten toestand. Bereid zeven bestaande rollen voor met unieke nieuwe tijdelijke credentials en een eindtijd, houd NOLOGIN tijdens de voorbereiding:
budget → bito_portal_budget_worker; account → bito_portal_account_admin; publication → bito_portal_internal_publication; legal → bito_portal_legal_admin; mandate → bito_portal_mandate_admin; followup → bito_portal_internal_followup; history → bito_portal_internal_history.
De bestaande Preview-only sensitive BITO_CONNECT_PORT_PASSWORDS verwacht exact de volgende 17 sleutels met verschillende geldige waarden: status, live, session, budget, offer, action, terms, onboarding, receipt, history, account, legal, mandate, seller, publication, followup, preferences. De overige tien waarden mogen uitsluitend unieke niet-operationele placeholders in het vereiste 64-hex-formaat zijn; hun rollen blijven NOLOGIN, ook in de externe Auth-database. Geen authenticatiegeheimen naar de browser. Laat de bevoegde operator uitsluitend melden dat de configuratie gereed is, zonder waarden te delen. Controleer nieuwe rol-/credential-binding, oude deployment-isolatie, expiry, juiste commit en flags vóór de beperkte activering. Een nieuw correct afgeschermd buildvenster en live read-only check blijven vereist; voorbereid is niet geopend. Behoud shutdown-procedure van dit document. Geen productie- of externe investeerderstoegang.

### Afhankelijkheden buiten B

C: bestaande lokale registry, snapshot- en geïsoleerde decodeproeven zijn geen productiehost. Kies en verifieer een daadwerkelijke productiegeschikte host binnen het afgesproken kostenplafond; sluit echte bronprovenance, onafhankelijke inhoudsvalidatie, immutable storage, worker/GC en intrekking integraal af. Tekst-only pilot uitsluitend na uitdrukkelijk gewijzigde scope, niet als vervanging voor C.

Definitieve vrijgave: het bewijs bevat 26 synthetische migratiefragmenten, 22 fysieke transportrollen, 17 HTTP-poorten en negen geslaagde fysieke acceptatiescenario's. A–F zijn review-only. Werkelijke schema-only CRM-replica (door bevoegde operator op vertrouwde machine), formele migraties en hersteltest blijven open; geen echte CRM-data exporteren. Juridisch goedgekeurde NDA/fee/mandaat/privacy/bewaartermijnen en daadwerkelijk pilot-/releaseakkoord ontbreken. Zie v1-vrijgavebesluit.md en media-production-release-gate.md. Geen productie-GO, geen nieuwe betaalde diensten, geen automatische activering of verzending.


## Aanvullende hosted eigenaaracceptatie — 5 december 2026

Nieuwe afzonderlijke, read-only CRM-preview dpl_6HmzB9Ubq1Foa4ptXKkVQtbsASqq, exact eerder CI-geteste commit 8d6c28ea64276002e659466f73ff8bf67df87dd9; geen productiepromotie. De eigenaar heeft via de eigen beheeromgeving nieuwe tijdelijke rolcredentials voorbereid en uitsluitend het fictieve CRM-testaccount opnieuw van een wachtwoord voorzien. De eerdere lokale RC1-bewijzen blijven afzonderlijk.

Eigenaar rapporteert vier van zes aanvullende controles geslaagd: investeerdersaccounts, verkopersmandaat, juridische historie, uitloggen/toegangsbeveiliging. Commerciële reacties niet gevonden; akkoordbewijs niet geaccepteerd. Samen met de twee eerder geaccepteerde controles: 6/8. Geen volledige B-acceptatie.

Afsluiting op verzoek uitgevoerd: zeven exacte CRM-transportrollen NOLOGIN en geldigheid verlopen; vier aangetroffen transportsessies beëindigd. Onafhankelijke readback CRM 0 transportlogins, 0 transportsessies, 7/7 gesloten/verlopen rollen, 0 enabled settings; externe Auth 0 transportlogins en 0 transportsessies. Alle 11 CRM- en 5 externe Preview-projectflags false. Fictieve publicatie gepauzeerd rev4 (released rev3), account opgeschort rev2; drie akkoordbewijzen, drie commerciële events en één bod behouden volgens telling. Geen volledige rijhashvergelijking of globale Auth-logout geclaimd. Immutable deployment kan nog bestaan tot/na scopeverval; tijdelijke transporttoegang afgesloten.

Diagnose:
- Runtime-log dpl_6HmzB9Ubq1Foa4ptXKkVQtbsASqq, 21:24:57 UTC, POST objectvoorwaarden: PostgresError too many connections for role bito_portal_account_admin. Dit is een concrete capaciteitsfout; nog niet bewezen als oorzaak van alle ontbrekende reacties of PDF-problemen. De eerdere cap 2 niet blind verhogen. Onderzoek parallelle init/fixture checks, pooling, cleanup, gecontroleerde read-only retries en gerichte foutafhandeling.
- ConnectPublicatieTab heeft een navigatieknop Commerciële reacties en ConnectInterestFollowup auto-loads de historie met filters. De eigenaar vond de reacties niet. Maak reacties, inclusief bod en koppeling naar native dossier, aantoonbaar vindbaar; onderscheid lege resultaten en laadfouten. Geen nieuwe feitelijke transacties toevoegen als workaround.
- ConnectAgreementHistory in objectdossier biedt uitsluitend .txt registratiebewijs; afzonderlijke relatieakkoord-PDF-route bestaat. Niet vastgesteld welke knop de eigenaar gebruikte of waarom een PDF ontbrak. Harmoniseer gebruikersroute, bewijsformat en foutafhandeling, controleer beide paden. Geen juridische geldigheid suggereren.
- De drie documenten in synthetic-legal-acceptance.mjs zijn expliciet fictief: testregistratieakkoord, aanvullende testclausule en testfee. Werkelijke NDA/fee/mandaat en juridische beoordeling blijven open.

Volgende ronde: twee gerichte UX-/transportbevindingen oplossen en bewijzen in CI; alleen noodzakelijke hosted hertest plus relevante regressies. Geen nieuwe testtoegang geactiveerd, geen nieuwe betaalde resources, geen productievrijgave.


## Gecombineerde functionele eigenaaracceptatie — 6 december 2026

Exacte geteste bron 9a0fd0fea48b42c483dd47116728b6dfc94e0715; Verify 47649180890, beide jobs geslaagd. 5412 tests geslaagd, 24 overgeslagen (984 testbestanden geslaagd, 22 overgeslagen); compiled browsercontrole voor aparte gebruikersbeheerroute, profielmenu, legacy redirect, scrollreset, terugnavigatie, synthetische biedingmomentopname en afmelden geslaagd. Afgeschermde preview dpl_3nzbvZ3xzqWidMjbgCBUf4XeSpSa, geen productiedoel.

Eigenaar rapporteert 9/9 geslaagd: gebruikersbeheer, terugnavigatie, interesse, bezichtiging, bieding, akkoordbewijs object, akkoordbewijs relatie, stabiliteit en uitloggen. Samen met de eerdere geslaagde investeerdersaccount-, mandaat- en historiecontroles sluit dit de functionele synthetische B-praktijkhertest af. Geen echte CRM-write-, productie- of juridische acceptatie. Native biedingsoverzicht is een expliciet gelabelde lokale testmomentopname.

Afsluiting: op 6 december 15:01 UTC zeven exacte tijdelijke CRM-transportrollen NOLOGIN en geldigheidsdatum in het verleden gezet; drie van drie resterende transportsessies beëindigd. Onafhankelijke readback 15:01:56 UTC: 0 LOGIN-rollen, 0 transportsessies, 7/7 gesloten/verlopen rollen, 0 enabled settings, één gepauzeerde publicatie rev4/released rev3, één opgeschort account rev2, drie akkoordbewijzen, drie interesse-events en één bieding. Externe Auth-database 0 LOGIN-rollen en 0 transportsessies. Alle 11 CRM- en 5 externe Preview-activeringsflags false. Geen volledige rijhashvergelijking of globale Auth-logout geclaimd. Runtime-logopvraging 14:02:15–15:02:15 UTC voor uitsluitend deze deployment: geen fout- of waarschuwingsrecords teruggegeven; ook geen requestPath- of level-groepen. Geen gemeten responstijden of bewijs van afwezigheid van alle runtimeproblemen.

### B-UX vervolg — open vóór definitieve vrijgave

Eigenaar meldt ondanks 9/9 functionele acceptatie: terug naar Publicatie na bieding of andere handeling voelt omslachtig, terugkeer laadt traag, teveel informatie staat in Publicatie terwijl aanvullende informatie in andere tabs staat. Functionele acceptatie is geen UX-eindacceptatie.

Bronbevindingen op exacte geteste commit: ObjectDetailPage mount ConnectPublicatieTab uitsluitend bij activeTab publicatie en demount bij verlaten; de workspace-effect reset state naar null en leest opnieuw bij mount. Na workspace-load worden reacties, mandaat/link/verlenging, publicatie-editor en akkoordhistorie in één lange sectie gemount. ConnectInterestFollowup en ConnectAgreementHistory starten eigen reads bij mount; andere subcomponenten kunnen extra requests doen. Full CRM preview serialiseert read-only transport bewust om rolcapaciteit te beschermen. Dit verklaart een plausibele keten van herlaadwerk, niet gemeten latency of bewezen enige oorzaak.

Voorgesteld ontwerp (nog niet geïmplementeerd of goedgekeurd):
- Publicatie: alleen externe publicatiestatus, zichtbaarheid, presentatie, mediaselectie, vrijgave en voor publicatie relevante voorwaarden. Compacte mandaat-/commerciële samenvatting met relevante verwijzingen, geen volledige herhaling.
- Dealflow: één werkplek voor commerciële reacties, bezichtigingsaanvragen, gekoppelde opvolging en bestaande native biedingen; duidelijke herkomst, selectie/behoud context, geen tweede bodrecord of parallel beheer.
- Juridisch / dossier: mandaat en objectgebonden digitale akkoordhistorie bij bestaande passende dossieronderdelen; relatiegebonden bevestigingen blijven in relatiedossier. Behoud onderscheid tussen bewijs, toegang, mandaatstatus en contractvoorwaarden. Exacte mapping afstemmen op bestaande tabs en zichtbaarheid; voorkom een verborgen juridische tab als er Connect-inhoud bestaat.
- Overzicht: beknopte status en actiepunten, geen extra volledige schermen. Directe details/terugkeer met context, zonder telkens terug naar Publicatie.
- Performance: meet koude/warme tabwissels en aantal reads per onderdeel met synthetische data; activeer uitsluitend benodigde onderdelen, hergebruik bevestigde read-state binnen de actieve object-/gebruikerssessie en invalideer na mutaties, identiteits-/objectwissel en logout; geen langdurige vertrouwelijke cache in browseropslag, geen stale autorisatieclaims, geen automatische replay van mutaties of verhoging van rolcapaciteit. Houd fouten expliciet en verifieer versies server-side.

Acceptatie van UX-vervolg: minder navigatiestappen; terugkeer naar relevante lijst/selectie; geen nieuwe onnodige reeks requests op tabwissel; duidelijke loading/empty/error states; geen ongeautoriseerde gegevens bij route- of accountwisseling; bestaande biedingen/mandaat/versies/PDF en 9 functionele controles blijven intact. Meet resultaten voordat verbetering wordt geclaimd. Scope beperkt tot bestaande CRM en bestaande rechten; geen productieactivering, betaalde resources of nieuwe juridische afspraken.

Definitieve productievrijgave blijft NO-GO: UX-review, echte CRM-bronnen en schema-/release-integratie, resterende dependencybevindingen, juridische goedkeuring, productiegeschikte media en worker/GC blijven afzonderlijke gates. Geen heropening van acceptatievenster door deze documentatie.
