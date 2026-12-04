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
