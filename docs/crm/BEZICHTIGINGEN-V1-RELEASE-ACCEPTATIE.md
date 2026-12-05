# Bezichtigingsbegeleiding V1 — release-acceptatie

Status: ontwikkelbranch, niet actief in productie. Geen nieuwe betaalde dienst. Niet deployen voordat onderstaande poorten aantoonbaar zijn gehaald.

## Technische poorten
- Laat de volledige Verify-workflow op de laatste commit voltooien (typecheck, Vitest, build).
- Laat de kandidatenregressie en geïsoleerde PostgreSQL-proef op dezelfde commit voltooien.
- Doel-schema: controleer FK's, RLS/grants, enumwaarden, contactmomentconstraints, actuele triggers en eventuele andere storagepolicies. Eerste metadata-inspectie: kernvelden en is_intern_gebruiker(_user_id uuid) aanwezig; service_role heeft execute.
- De storageproef gebruikt een synthetische catalogus: geen bewijs van echte Storage HTTP API. Test upload/download/verwijderen en externe/anon weigering via echte geïsoleerde lokale Supabase. Controleer MIME, bestandsgrootte, opslaglimiet, race tussen afronden en upload, intrekken toegang. Geen productie- of klantdata. Geen extra betaald project.
- Verifieer iCal-service met synthetische tokens: interne rol, ingetrokken token, externe rol, stabiele UID bij herplanning, annulering, geen dubbelen, geen legacy-verlies bij meerdere toekomstige afspraken. Bewust standaard 60 min. Beide flags uit totdat schema en agenda getest zijn.
- Verifieer dat historische FK's geen bestaande operationele verwijder-/mergeprocessen onbedoeld blokkeren.
- Maak na proef pas definitieve migratiebestanden volgens bestaande Supabase-migratieprocedure; conceptbestanden niet blind uitvoeren.
- UI flag VITE_CRM_BEZICHTIGINGEN_V1 en edge flag CRM_BEZICHTIGINGEN_V1 standaard uit. Geen productie-activatie of merge zolang tests niet groen zijn.

## Functionele test (fictief object en kandidaat)
1. Open dashboard, object, relatie, kandidaat en gefilterd overzicht. Plan een afspraak, selecteer type, controleer vraagprijs en fee als bestaande CRM-gegevens.
2. Plan een tweede afspraak voor dezelfde kandidaat; herplan één afspraak. Controleer tijdzone Amsterdam en stabiele agenda-UID.
3. Voeg bestaande relatie en twee individuele contactpersonen toe. Verwijder één; geen nieuwe kandidaat aanmaken.
4. Voeg synthetische foto/PDF toe en download deze; oversize en ongeldige MIME moeten worden geweigerd. Geen publiek bestand of externe toegang.
5. Start optioneel; noteer checklist, observatie en bezwaren; sla op en open opnieuw. Test stale update via twee clients.
6. Rond direct af zonder vervolg; precies één contactmoment, geen taak, geen bieding. Rond tweede met vervolg af; één canonieke taak bij kandidaat.
7. Test afwijkende bestaande vervolgactie: transactie mag geen contactmoment of taak half opslaan. Annuleer of registreer no-show; geen automatisch bod of fee.
8. Bekijk intern verslag en handmatig geschreven verkopersconcept; geen automatische verzending of overdracht interne info.
9. Controleer historische registratie en bijlagen; niet wijzigen. Controleer dat bestaande taakafronding, dossiers en pipeline ongewijzigd werken.
10. Controleer conversie uitsluitend op daadwerkelijk geregistreerde latere kopersbiedingen; geen causaliteitsclaim. Conversie naar gerealiseerde transacties nog open.
11. Test mobiel web op kleine viewport; native iOS-integratie blijft apart open totdat gedeelde backend en native build gereed zijn.

## Releasebesluit
Geen productie-uitrol tot de noodzakelijke technische en functionele poorten zijn gehaald. Eerst lokale/afgeschermde acceptatie. Indien dat niet kan zonder extra kosten, niet automatisch betaalde infrastructuur provisioneren. Documenteer blokkades en behoud flags uit. Bij rollback eerst flags uit; verwijder nooit historische registraties of uploads.


## Acceptatiebesluit 5 december 2026 — UX V3

- Gebruiker: functionele workflow, historie, intern verslag en verkopersconcept goedgekeurd; UX V3 positief bevestigd na verwerking van feedback.
- UX V3 web Verify: run 47491378128 geslaagd; kandidatenregressie 47491378160 geslaagd; databaseproef 47491378117 geslaagd.
- UX V3 browseracceptatie: run 47491435895, 3/3 tests; fictieve gegevens, gesimuleerde opslag en deelnemers/bijlagen niet aangesloten.
- Werkelijke lokale Auth/REST/Storage: run 47457090939 geslaagd op oudere, ongewijzigde kerncontractversie; na release-hardening opnieuw uitvoeren.
- Agenda-handler: run 47458099613 geslaagd met gesimuleerde databaseverbinding; werkelijk live agenda-abonnement en cache nog niet gevalideerd.
- Alleen-lezen inspectie productie: interne RLS voor kern-CRM-tabellen; vereiste privileges aanwezig; contactpersonen worden fysiek verwijderd, relaties via soft-delete. Historische FK's blijven restrictief. Systeemcontactmomenten zijn in de bestaande UI niet wijzigbaar, maar algemene API-policies lieten wijzigingen toe: conceptmigratie beschermt nu specifiek bezichtigingscontacten. Gewone contactmomenten moeten wijzigbaar/verwijderbaar blijven. Bij gekoppelde contactpersoon wordt fysieke verwijdering geweigerd met een begrijpelijke melding. Dit is een bewuste bewaarkeuze, geen algemene blokkade voor contactpersonen.
- Agenda service-role krijgt expliciete leesrechten op de nieuwe bezichtigingstabel. Geen reliance op default grants.
- Nieuwe release-hardening commits vereisen nieuwe CI en lokale API-proef. Productieconfiguratie, risico op races rond Storage-afronding, merge/verwijdergedrag en uitvoering van definitieve migratie zijn nog open. Geen productie-activatie.

### Volgorde livegang
1. Verifieer nieuwe CI, API-proef en doelconfiguratie; reconcileer open historische relaties en legacy agenda-items.
2. Stel versiegebonden actieve migratie op uit geteste concepten; controleer backup/herstel, migratiehistorie en target. Houd feature flags uit.
3. Pas uitsluitend additieve migratie toe in expliciet geverifieerd CRM-project; controleer catalogus, grants, RLS en smoke test zonder echte commerciële dossiers te wijzigen.
4. Bouw/deploy code met module uit; verifieer bestaand CRM, schakel webflag gecontroleerd in; agenda-flag pas na geverifieerde edge-functie.
5. Bij incident: flags uit en vorige frontendversie herstellen; nieuwe records behouden. Geen destructieve rollback.
