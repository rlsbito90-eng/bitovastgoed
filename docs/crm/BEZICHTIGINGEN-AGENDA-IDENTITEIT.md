# Agenda-integratie: expliciete overdracht van legacy-afspraken

Issue #681. Ontwikkelstap 1 — niet actief in productie.

## Probleem
De bestaande datum-/tijdvergelijking kan na herplanning een oude afspraak opnieuw tonen. Zij kan bovendien onafhankelijke afspraken op dezelfde dag ten onrechte als duplicaat behandelen.

## Contract
- Een legacy-afspraak heeft een bronsoort (`pipeline` of `deal`), bronrij-ID en een duurzame **occurrence-ID** (afspraakgeneratie). Een bronrij-ID of datum alleen is onvoldoende.
- De database moet een nieuwe occurrence-ID aanmaken bij het creëren, vervangen, verplaatsen of opnieuw invullen van een legacy-afspraak; alleen wijzigen van een niet-agendaveld mag de identiteit niet veranderen.
- Bij overdracht selecteert een interne gebruiker expliciet de betreffende legacy-afspraak en de bestaande canonieke bezichtiging. De backend moet identiteit, object, kandidaat, actuele revisie en autorisatie transactioneel controleren; geen automatische overname op basis van overeenkomende datum. Bij gelijktijdige wijzigingen wordt de overdracht geweigerd.
- Eén occurrence kan aan hoogstens één bezoek gekoppeld worden. Een bezoek mag twee expliciet bevestigde legacy-bronnen hebben (deal en pipeline). Geen historische rijen of afspraken verwijderen.
- De agenda toont een bestaande legacy-afspraak tenzij er precies één geldige expliciete overdracht is. Bij onbekende bron, verdwenen bezoek, inconsistente kandidaat of conflict: legacy behouden en signaleren; nooit stilzwijgend gegevens verliezen.
- De canonieke UID blijft dezelfde bij herplanning, afronding, annulering en no-show; een andere bezichtiging heeft een eigen UID.

## Implementatie in deze stap
Pure beslisfunctie `legacyCoveredByBinding` met regressieproeven. Deze heeft bewust nog geen aanroep in de actieve feed: een lege of verzonnen occurrence-ID mag niet als echte overdracht gelden. Oude code blijft ongewijzigd.

## Resterende stappen
1. Ontwerp additief databasecontract en interne autorisatie; gevalideerde occurrence-generatie, unieke koppeling, audit, bestaande updatepaden en race-proeven. Historische record(s) alleen na expliciete bevestiging koppelen. Geen migratie op productie vóór geïsoleerde proef.
2. Sluit gecontroleerde leesroute en expliciete overdracht in CRM aan. Vervang de twee bestaande datumheuristieken in de nieuwe feed pas wanneer alle conflicten zijn ingediend ter beoordeling; bij een onvolledige dataset niet vrijgeven.
3. Koppel canonieke UID en status aan iCal; test bestaande eventtypen, tijdzones, annulering, herplanning, client-refresh en privacy. Bestaande feed/flag ongemoeid tot geverifieerde live proef. De helper alleen is geen volledige agenda-integratie.
