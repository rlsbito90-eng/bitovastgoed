# Bito Connect V1 — vrijgavebesluit en overdracht

**NO-GO voor productie.** Deze overdracht is geen autorisatie om migraties toe te passen, een bestaande database te wijzigen, een deployment te starten of echte mails te verzenden.

## Laatste bewezen functionele basis

- PR #656, branch feat/investeerdersportal-fundering; draft, geen merge; automatische branchdeployment uit.
- Commit c0e41550af27a2e694cfd452367fec6f7fcef964: Portal database verify 46992654675 geslaagd, inclusief investeerder Chromium, digitale verkoper Chromium, CRM-clientcontract, concurrent bod, kill switch, gescheiden fysieke databases, 21 transportrollen en meerdere dagen voor bezichtigingsvoorkeuren. Verify 46992654651: portal-database geslaagd; algemene verify afzonderlijk controleren.
- Opvolgende vrijgavewijziging neemt de bestaande brochuregenerator op in dezelfde staging-hostvalidator, vaste query-inventaris en onafhankelijke rechtenmatrix. Hierdoor 22 rollen (17 HTTP, 5 workers). Nieuwe CI vereist; oude bewijs geldt niet automatisch voor de nieuwe checkout.
- De CI-artefacten leveren 26 geordende kandidaatfragmenten met SHA-256, een met `\\quit` geblokkeerde reviewbundel, metadata-catalogi, functie-inventaris en browserbeelden. Het nieuwe release-evidence-index.json bindt deze aan de werkelijke checkout en PR-head/base en controleert hun inhoud; releaseApproved blijft false.

## Beslissingen en volgorde voor de daadwerkelijke vrijgave

| Poort | Wie / actie | Vereist resultaat | Nu |
|---|---|---|---|
| G1 | Technische controle en eigenaar | Exacte releasecommit groen in Verify en database/Chromium; visuele beoordeling | Technisch grotendeels bewezen; nieuwe CI en eigenaarreview open |
| G2 | Eigenaar autoriseert read-only broncatalogus en geïsoleerde replica; technisch review | Formele migraties A–F, exact afhankelijkhedenregister, verwijdersemantiek en herstelrehearsal | Open |
| G3 | Technische review CRM-grens | Werkelijke bestaande consumers, RLS/ACL, Storage, security advisors, herstelpad | Open |
| G4 | Eigenaar kiest infrastructuur en kostenplafond | Gescheiden CRM/auth-testdoelen buiten CRM en BAG-shadow, daadwerkelijke provider-/sessiecheck, beperkte serverrollen, TLS, ingress en werkende API-routes | Open |
| G5 | Technische review | Echte immutable bronopslag en onafhankelijke bestandsvalidatie, PDF-/fotoketen | Open |
| G6 | Eigenaar en juridisch adviseur | Definitieve, versiegebonden platform-NDA, object-NDA, fee, mandaat, privacy en bewaartermijnen | Open |
| G7 | Eigenaar en technisch review | Beperkte proefgebruikers, workerplanning, foutbewaking, hersteltest, keuze aanbodmail en expliciet vrijgaveakkoord | Open |

De bestaande CRM- en BAG-shadow-projecten worden niet hergebruikt als testdoel. Geen abonnement of nieuw cloudproject zonder kostenakkoord. De huidige Vercel-branch is SPA-only; de serverrouter is staging-only en niet als echte productie-ingress geconfigureerd. Dit is een daadwerkelijke afhankelijkheid, geen vinkje dat door CI kan worden vervangen.

**Aanbodmail:** adviseer gefaseerde activering: eerste gecontroleerde pilot met verzending uitgeschakeld; voorkeuren en interne opvolging blijven behouden. Niet stilzwijgend schrappen uit V1; eigenaar moet dit expliciet goedkeuren of de volledige provider-/uitschrijf-/dispatchketen vóór livegang laten valideren. Auth-verificatie-/inlogmails zijn hiervan afzonderlijk en noodzakelijk voor echte toegang.

## Releasevolgorde (alleen na positieve poorten)

1. Bevries exact goedgekeurde PR-head en werkelijke main-base. Reconcileer main en voer CI opnieuw uit na integratie; geen automatische merge op basis van oude resultaten. Beoordeel zeven eerder overgenomen CRM-paden opnieuw.
2. Leg schema- en opslagherstelpunten vast; controleer database- en provideridentiteit zonder secrets in de rapportage. Test formele migraties en minimale rollen eerst op geautoriseerde replica.
3. Pas uitsluitend expliciet beoordeelde migraties toe tijdens apart goedgekeurd releasevenster; instellingen blijven uitgeschakeld. Geen fixturedata, testgrants of historische bypassfuncties. Verifieer bestaande CRM-functionaliteit.
4. Configureer echte identiteit, ingress, aparte workercredentials, immutable storage, juridische versies en planning. Start met gesloten externe toegang. Geen automatische verkooppublicatie of verzending.
5. Voer pilot uit met afzonderlijk goedgekeurde testaccounts, testobject, bewijs, interesse, meerdere bezoekmomenten, bod, CRM-opvolging, opschorting en intrekking. Bevestig herstel en datamigratie. Eigenaar beoordeelt mobiele/desktopweergave en akkoordteksten.
6. Pas na vastgelegd GO en afzonderlijk toestemming voor livegang gecontroleerd externe toegang openen. Nacontrole: CRM blijft functioneren, uitsluitend goedgekeurde accounts en publicaties zichtbaar, geen onverwachte mails, geen dubbele transacties of 5xx-pieken. Volledige mailactivering apart goedkeuren.

## Stopcriteria en terugval

Stop bij ongeautoriseerde toegang, onjuist akkoord of publicatie, inconsistente CRM-registratie, onverklaarde 5xx-pieken, onbedoelde verzending of credential-/targetmismatch. Sluit ingress, deactiveer Connect, stop workers, trek betreffende sessies in, behoud juridische/transactionele historie. Leg incident en laatst bewezen release vast. Niets destructief terugdraaien of bewijs verwijderen; gebruik beoordeelde forward fix of herstelstrategie. Heropen uitsluitend na nieuwe verificatie en expliciet GO. De synthetische kill-switch en concurrentieproef zijn geslaagd, geen claim van uitgevoerde productiehersteltest.

## Status

Programmeerscope bevroren. Geen nieuwe V1-functionaliteit nodig om de huidige synthetische acceptatie te beoordelen. De ontbrekende infrastructuur, formele migraties, juridische goedkeuring, werkelijke bestandscontrole en pilot zijn daadwerkelijke blokkerende vrijgavevoorwaarden. Blok 1 blijft open. Geen cloudcreatie, echte verzending, productieaanpassing of merge in deze overdracht.


## Operationele voortgang — 3 december 2026

Bewezen basis b3ddc771c873f6e9f06c4d83f7bf7800c53b4278: Verify 46993906435 beide jobs groen (983 testsuites geslaagd, 22 overgeslagen), Portal database verify 46993906406 groen met 26 kandidaat-hashes, 22 fysieke rollen, verkoper Chromium en release-index. Nieuwe providerproef gebruikt een vastgezette Supabase CLI 2.113.0 in een aparte tijdelijke CI-directory, zonder gekoppelde repositoryconfiguratie, cloudtoken, externe mail, productiebron of cloudproject. Echte lokale Auth en Storage: actueel ondertekend token, bevestigd testaccount, exacte sessiepoort met afzonderlijke login, cross-user denial, werkelijke logout; private Storage met byte-digest, weigering publieke en geauthenticeerde directe toegang en upload zonder overwrite. Geen aanpassing aan staging/production issuer- of hostvalidatie. CI vereist; dit is geen echte gehoste providerintegratie, mailconfirmatieflow, immutable providerbinding of onafhankelijke sanitizer. Nieuwe CI-job kan runner-minuten verbruiken; geen nieuw abonnement.

Supabase inventaris opnieuw read-only: actief CRM en inactieve BAG-shadow; geen geautoriseerde nieuwe doelen. Lokale Supabase is kostenvrij wat betreft cloudprojecten; hosted plan en precieze kosten nog niet bevestigd. Officiële referenties: https://supabase.com/docs/guides/local-development ; https://supabase.com/docs/guides/auth/sessions ; https://supabase.com/docs/guides/platform/billing-on-supabase . Geen projectcreatie of toegang tot bestaande DB. G2–G7 blijven open; bespreek uitsluitend de echte hosting-/catalogus-/juridische vrijgavebeslissingen nadat het nieuwe bewijs is gecontroleerd.
