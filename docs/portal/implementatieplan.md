# Investeerdersportal – gefaseerde implementatie

Status: eerste ontwikkelbranch, niet vrijgegeven. Geen productiemigratie of WordPress-wijziging in deze fase.

## Architectuurgrenzen
- Publieke WordPress-landingspagina en bestaand investeringsprofielformulier behouden.
- Portal bij voorkeur eigen Vercel-deployment uit dezelfde repository, eigen entrypoint, geen interne providers of CRM-bundle nodig. Domein en deployment nog te besluiten.
- Supabase Auth voor identiteit; afzonderlijke portal-accountstatus en machtigingen. Nooit een interne rol toekennen aan externe partijen. CRM-rollen expliciet allowlisten.
- CRM blijft bron voor relaties, contactpersonen, objecten, pipeline, biedingen, taken. Publicatie is een goedgekeurde externe snapshot; geen generieke CRM-API voor externe gebruikers.
- Elke backend-aanvraag controleert actuele accountstatus, e-mailverificatie, relatiekoppeling, objectbeschikbaarheid en publicatie/machtiging. Geen autorisatie via user_metadata of clientclaims. RLS en grants auditen, inclusief RPC's, views, Storage, Realtime en service-role functies.
- Publieke teaser is een afzonderlijke beperkte projectie, nooit een gefilterde volledige objectrij in de browser. Default geen adres, herleidbare foto of intern document. Privébestanden pas na controle via korte downloadmachtiging. Geen publieke cache van besloten gegevens.

## Fases en acceptatie
1. **Fundering:** expliciete interne rolfilter, referentiemodel voor publicatietoegang en regressietests. Voorbereiden staging met synthetische data. Volledige audit van CRM/RLS/API/opslag voordat externe authenticatie wordt geactiveerd. Deze branch implementeert alleen de eerste drie onderdelen.
2. **Toegang:** registratie/verificatie, uitnodiging, handmatige goedkeuring, koppeling met relatie én contactpersoon, meerdere personen per relatie, opschorten/intrekken. Exacte mailmatch is slechts een voorstel. Geen overschrijving van bestaande relaties. Bestaande website-intake benutten waar passend. Eigen portal-accounttabel en toegangsaanvragen, geen externe user_roles.
3. **Proposities:** vanuit bestaand object, nieuw object of ontvangen verkopersaanmelding; concept, publicatiepreview, verkoperstoestemming, expliciete vrijgave per veld en versie, publicatie pauzeren/intrekken, definitief onbeschikbaar object automatisch blokkeren. Vier niveaus: openbare teaser, alle goedgekeurden, geselecteerde relaties, individueel vertrouwelijk. Interne objectstatus/trajectfase behouden.
4. **Portal:** overzicht, filters, details, eigen interesses, bezichtigingsaanvragen en biedingen. Geen toegang tot CRM-layout of interne API's.
5. **Transactie:** interesse en bieding via beveiligde serverfunctie; gebruik bestaande object_pipeline en biedingen. Unieke object-relatie, geen fase terugzetten, eerdere afwijzing/heractivatie ter beoordeling, idempotente inzending en opvolgtaak. Indicatief en definitief, k.k. standaard, geldigheid, levering, voorwaarden, courtageversie en ontvangstbewijs. Centrale voorwaarden: financiering, DD, positieve bezichtiging, bouwkundig, bodem/milieu, vergunning, planologie, interne goedkeuring, fiscale/juridische structuur, taxatie, verkoop ander vastgoed; leveringsvoorwaarden leeg/vrij van huur, vrij van gebruik, behoud huurcontracten, splitsing. Vrije tekst; per object toegestaan/bespreekbaar/niet toegestaan. Geen automatische acceptatie of verzending aan verkoper.
6. **Aanbod ontvangen:** laagdrempelig vertrouwelijk aanmeldformulier zonder accountplicht; intakebuffer, deduplicatie, bronbehoud, beoordeling, koppeling of nieuw object. Uploads privé, bestandstype/omvang/malwarescan. Later verkopersomgeving uitsluitend eigen aanmeldingen en vrijgegeven voortgang. Verkoper publiceert nooit zelf.
7. **Profielen en feedback:** bestaande taxonomie en criteria gebruiken; meerdere strategieprofielen, investeerder beheert eigen opgegeven voorkeuren, provenance en wijzigingshistorie. Conflicten met geverifieerde criteria ter beoordeling. Niet-passend feedback optioneel, objectgebonden; geen automatische harde uitsluiting uit een losse afwijzing. Tijdelijke aankooppauze, bewaren en geaggregeerde marktfeedback.
8. **Distributie:** matching als aanbeveling; handmatige selectie/uitsluiting altijd mogelijk binnen toestemming en autorisatie. Machtiging, melding en kandidaatregistratie apart. Directe alerts en gepersonaliseerd weekoverzicht, opt-in, afmelden, preview en handmatige vrijgave eerst. Controleer rechten en actualiteit opnieuw bij verzending. Queue, deduplicatie, retries, verzendstatus en kostengrenzen. Geen leeg of kunstmatig vernieuwd overzicht.
9. **Vrijgave:** WordPress-integratie, pilot met kleine groep, test op ongeautoriseerde API/URL/Storage-toegang, accountintrekking, dubbele inzendingen, oude prijsversies, gelijktijdige biedingen. Geen livegang totdat regressietests en securitytests slagen. Staging-belastingtests 50/100/250/500 gelijktijdige gebruikers als scenario's, niet als gegarandeerde capaciteit. Meet p95, fouten, databaseconnecties, CRM-responstijden, kosten en herstel. Capaciteit en drempels bepalen op basis van gemeten baseline. Portal kill switch, afzonderlijke rate limits en prioriteit voor transacties/CRM. Geen productiebelastingtest zonder expliciete vrijgave.

## Nog te verifiëren
Actieve productiedatabase en hostingconfiguratie, alle bestaande policies en grants, authenticatietrigger/roltoekenning, exacte status- en kandidaattransities, biedingsworkflow, e-mailprovider en privacy/biedingsvoorwaarden, acceptatiecriteria voor performance. Geen echte relaties of objecten in tests of publieke broncode opnemen.

## Testen
`npm run test -- src/lib/portal/publicatieToegang.test.ts`
`npx tsc --noEmit`
`npm run build`

Het TypeScript-referentiemodel is geen backendbeveiliging; serverimplementatie en integratietests blijven vereist.
