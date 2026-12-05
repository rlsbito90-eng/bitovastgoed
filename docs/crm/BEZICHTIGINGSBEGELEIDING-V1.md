# Bezichtigingsbegeleiding en commerciële opvolging V1

Status: ontwikkelbranch, niet uitgerold. Baseline: fa27b192144c6cac32c897875b30aaeb56cfb4a4.

## Architectuur
- Eén bezichtiging verwijst naar één bestaande object_pipeline-kandidaat; object en primaire koper worden daaruit afgeleid. Meerdere bezoeken per kandidaat zijn toegestaan. Extra aanwezigen via afzonderlijke koppelingen met relaties/contactpersonen; geen automatische nieuwe relaties.
- Objectpipeline is de commerciële waarheid. Een bezoek mag geen bod, onderhandeling, afwijzing of closing terugzetten. Planning van een vervolgbezoek is geen nieuwe pipelinefase. Pipelinefase en fee worden pas expliciet bevestigd; fee akkoord wordt nooit uit interesse afgeleid.
- Contactmomenten blijven de centrale tijdlijn. Bij afronden één canoniek contactmoment (type bezichtiging), stabiele system_key per bezoek, transactioneel met afronding. Geen contactmoment bij annulering/no-show. Geen dubbele notities.
- Gebruik bestaande pipelineNextActionIdentity voor een expliciet overeengekomen vervolgactie; toon eventueel bestaande open taak en vraag alleen bij conflicten of die wordt vervangen. Geen dubbele actieve opvolgtaak.
- Biedingen blijven in de bestaande module; een mondelinge prijsverwachting is geen ontvangen bod.
- Agenda: bestaande pipeline-bezichtigingsdatum is legacy; kies bij integratie één canonieke bezoekbron, behoud historische gegevens en voorkom dubbele agenda-items.
- Autorisatie: bestaande interne rolcontrole, geen Bito Connect-investeerderstoegang. Geen opslag van foto's in publieke buckets. Geen automatische e-mails.
- V1: expliciet vastgoedtype voor checklist (later mapping vanuit CRM-taxonomie); checklistsnapshot bij plannen, antwoorden apart, geen verplicht afvinken om een bezoek af te ronden. Tijden in timestamptz, presentatie Europe/Amsterdam.
- Statussen: gepland, in_uitvoering, afgerond, geannuleerd, niet_verschenen. Herplanning wijzigt een gepland bezoek; na terminale status een nieuw bezoek. Historie blijft behouden.
- Volgende actie is optioneel; indien vastgelegd actie + datum. Onbekend blijft onbekend. Geen automatische afwijzing, prijsindicatie of fee-bevestiging.

## UI-integratie
1. Objectdetail/kandidaat: knop Bezichtiging plannen met bestaande context.
2. Overzicht: aankomend, vandaag, open opvolging, historie; filter object/kandidaat/status.
3. Detail: dossier, voorbereiding, rondgang, commerciële evaluatie, expliciete opvolging.
4. Mobiel: grote bediening, beknopte notities, direct afronden; iOS gebruikt dezelfde backend, geen tweede database.

## Releasepoorten
- SQL-ontwerp in migration-drafts; nog geen actieve migratie. Controleer actuele doel-DB, rolmodel, soft-delete-beleid, FK's, grants en RLS in geïsoleerde omgeving.
- Test interne gebruiker, externe gebruiker, anon; meervoudig bezoek, annulering/no-show, fout bij afronden, retry zonder duplicaten, bestaande pipeline niet terugzetten, agenda zonder duplicaten.
- Typecheck, Vitest, build, mobiele acceptatie, iOS-integratie. Geen productie-uitrol vóór geslaagde controles.
- Geen echte dossiergegevens in broncode, testfixtures of logs. Geen betaalde externe API's of nieuwe infrastructuur.
