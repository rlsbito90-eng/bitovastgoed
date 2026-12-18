# Bito AI — permanente kostenregistratie V1 (2026-12-18)

## Broncode en grenzen

- Nieuwe SQL-draft: `supabase/migration-drafts/bito_ai_budget_v1.sql`. Geen
  productiemigratie of automatisch deploymentpad. Seed: AI uit, prijsvalidatie
  uit, budgetten nul. Geen wijziging in bestaande CRM-, Radar- of Connect-tabellen.
- Eigen private, niet via de Data API te exposen schema `bito_ai_private`.
  RLS staat aan; anon/authenticated hebben geen schema-, tabel- of RPC-rechten.
  Service-role mag server-only RPC's uitvoeren. De openbare RPC-functies zijn
  SECURITY INVOKER, met vaste search_path en gekwalificeerde tabelnamen.
- De server gebruikt `budget.mjs`, leest de canonieke policy en stuurt alleen
  boekingsmetadata, geen prompts, antwoorden of API-secret. De database
  rekent reservering en werkelijke charge zelfstandig uit; policyversie en
  prijs/model-snapshot voorkomen gebruik van verouderde configuratie.
- Het model, service tier (standaard), prijzen en volle provider-inputbovengrens
  moeten vóór activering aantoonbaar zijn gevalideerd. Geen live model gekozen,
  geen facturering geactiveerd. USD-micros zijn niet euro's: conservatieve
  valuta-/belastingbuffer blijft vereist voordat EUR-plafond wordt geactiveerd.

## Boekingsmodel

| Situatie | Kostenbehandeling |
|---|---|
| Voor provider-aanroep | Worst-case bedrag atomair reserveren |
| Bekende usage | Geldige charge herberekenen met opgeslagen tarieven |
| Herhaalde request-ID (ook andere actor) | Blokkeren vóór provider-aanroep |
| Herhaalde zelfde settlement | Idempotent, niet dubbel boeken |
| Fout, afwijkende usage, timeout | Hele reservering blijft staan; pauzeren |
| Oudere niet-afgeronde reservering | Niet automatisch vrijgeven; na 5 min nieuwe calls pauzeren |
| Dag-/maandgrens | Alle open reserveringen blijven meetellen, bekende charge telt conservatief in beide betrokken perioden |

De singleton-policy wordt bij reserveren/afrekenen/pauzeren daadwerkelijk
geüpdatet en gelockt vóór het boekingsbesluit. Dit serialiseert alle
concurrente budgetmutaties in READ COMMITTED; bij stale REPEATABLE READ
snapshot hoort een serialization error tot fail-closed te leiden. Alleen
na een gecommitteerd positief reserve-resultaat kan de provider worden
aangeroepen.

Waarschuwingen bij 50%, 80% en 100% gebruiken het maandtotaal
(inclusief reserveringen). Dag-, maand- én dagelijkse requestlimiet
worden onafhankelijk bewaakt. Schrijven naar het beleidsplafond is niet
toegestaan aan de normale service-role runtime; pauzeren kan, uit de pauze
halen niet. De prijsvalidatie en eventuele handmatige reconciliatie/
heractivering moeten via een afzonderlijke gecontroleerde procedure worden
ontworpen. Een onzekere boeking wordt nooit als nul afgerekend.

Dit plafond geldt alleen voor Bito AI. De bestaande Off-Market Radar
en eventueel ander API-gebruik vereisen bij uiteindelijke activatie een
afzonderlijk API-project en/of geconsolideerde kostencontrole.

## Teststrategie

- `node --test tests/bito-ai/*.test.mjs` (21 lokale tests; geen echte API).
- `tests/bito-ai/budget-ledger.assert.sql`: SQL/rollen/RLS, prijsrevision,
  reservering, afrekening, ID-herhaling, actorbinding, dag/maand/requestlimieten,
  onzekerheid, stale holds en Amsterdamse kalendergrens.
- `tests/bito-ai/run-budget-postgres-proof.sh`: alleen op tijdelijke,
  localhost PostgreSQL-database met exact de vooraf geconfigureerde CI-naam;
  9 concurrerende verzoeken tegen 1 beschikbare reservering; stale snapshot
  onder REPEATABLE READ moet falen. Geen productie-/stagingconnectie.
- Een afgescheiden standaard GitHub-hosted CI-runner met PostgreSQL 17
  voert de proeven uit. De SQL-draft is geen geregistreerde migratie en mag
  pas na onafhankelijke beoordeling, echte DB-proef en doelprojectcontrole
  tot migratie worden omgezet. De CI-workflow is beperkt tot deze branch.

## Volgende tranche

Bouw de interne serverroute met de bestaande admin/session-authority,
verbonden policy/ledger-adapter, uitsluitend handmatige tekstbewerking.
Zonder bevestigde DB-vrijgave, geautoriseerd budget, prijsconfiguratie en
server-only API-key blijft deze route uit. Maak een expliciete readback
van de rechten, kosten, budgetstatus en provider-usage onderdeel van de
latere liveproef.
