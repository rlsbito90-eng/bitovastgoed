# CRM — commerciële prioriteit en ondernemingen per persoon

Status: ontwikkelbranch, gedeeltelijke implementatie; niet gereed voor productie. De bestaande CRM-database is alleen read-only onderzocht. De tabellen objecten, object_pipeline, deals, relaties en relatie_contactpersonen bestaan; de hieronder bedoelde velden ontbreken nog. Bestaande interne RLS blijft leidend. Geen wijziging van rollen, toegangsrechten of bestaande records buiten de uiteindelijke gecontroleerde schema-uitbreiding.

## Prioriteit
- Object: hoog/normaal/laag, default normaal. Objectdeal gebruikt dezelfde bron; een kandidaatoverride kan expliciet hoog/normaal/laag zijn. Null betekent erven. Een expliciet normaal blijft normaal als object wijzigt.
- Status, fase, matchscore, interesse, fee en taakprioriteit worden niet veranderd. Geen automatische push of taak door een prioriteitswijziging.
- Deze branch bevat domeinlogica, store-mapping, objectdetail, objectlijst met filter/sortering, kandidaatformulier en kandidaatlijst met filter/sortering. Normale prioriteit wordt in objectlijst niet extra geaccentueerd.
- Nog te integreren: pipelinekanbans, dashboard/werkvoorraad (harde deadlines blijven voorgaan), transactiedetails en eventuele afzonderlijke dealoverride. Prioriteitfilter moet worden opgenomen in bestaande terugkeernavigatie.

## Ondernemingen
- Hergebruik bestaande relaties als onderneminggebonden CRM-records, inclusief KvK, website, profielen en gekoppelde transacties. Geen vervanging van bestaande IDs of foreign keys. Handelsnamen van dezelfde rechtspersoon worden onderscheiden van afzonderlijke ondernemingen; aparte handelsnaamfunctie volgt.
- Voeg stabiele persoonidentiteit toe aan bestaande relatie_contactpersonen. Elke bestaande contactrij krijgt eerst een eigen identiteit (geen automatische samenvoeging). Bedrijfsspecifieke functie, telefoon, e-mail en notities blijven lokaal. Bij expliciete koppeling kan dezelfde persoon verschillende bedrijven vertegenwoordigen. Eén bedrijf mag meerdere personen hebben.
- De branch bevat een koppelselectie in het bestaande contactformulier en links naar andere ondernemingen in het contactpersonenpanel. Bestaande contactrecords met reeds meerdere koppelingen worden niet automatisch gesplitst. Een loskoppel-/herstelworkflow en afzonderlijke centrale persoonsweergave volgen.
- Matching: het helpercontract groepeert uitsluitend op expliciete persoonidentiteit; onderliggende relaties, zoekprofielen en kandidaatregistraties blijven intact. Nog niet geïntegreerd in de daadwerkelijke matchingweergave. Een bedrijf met meerdere contactpersonen vereist een expliciete contactkeuze; nooit automatisch op naam of primaire status samenvoegen.
- Geen automatische deduplicatie of herverdeling van bestaande biedingen, relaties of CRM-historie.

## Schemaontwerp (niet uitgevoerd, alleen review)
Onderstaande SQL is een voorstel op basis van de read-only schemacontrole; geen release-migratiebestand. Eerst lokaal/staging valideren, bestaande constraints, triggers, grants, gegenereerde typen, RLS en migratievolgorde controleren en daarna de formele migratie genereren.

```sql
begin;
alter table public.objecten
  add column commerciele_prioriteit text not null default 'normaal'
  check (commerciele_prioriteit in ('hoog','normaal','laag'));
alter table public.object_pipeline
  add column commerciele_prioriteit text
  check (commerciele_prioriteit in ('hoog','normaal','laag'));
-- Stable identity per contact association; no guessing or merging during backfill.
alter table public.relatie_contactpersonen add column persoon_id uuid;
update public.relatie_contactpersonen set persoon_id = id where persoon_id is null;
alter table public.relatie_contactpersonen
  alter column persoon_id set default gen_random_uuid(),
  alter column persoon_id set not null;
alter table public.relatie_contactpersonen
  add constraint relatie_contactpersonen_relatie_persoon_unique unique (relatie_id,persoon_id);
create index relatie_contactpersonen_persoon_idx on public.relatie_contactpersonen(persoon_id);
commit;
```

No production SQL until staging build, regression and RLS tests succeed. This draft does not install or expose new tables.

## Acceptatie
1. Existing records still read normally and retain all IDs, profiles, offers, tasks, phases and contact history.
2. Change object priority, reload, verify persistence; default normal for new and old objects.
3. Candidate follows object until override; explicit normal, high and low; revert to object; verify filters and sort, including archived/withdrawn.
4. Existing task reminders and rejection/reactivation flows unchanged.
5. Create second company/contact and explicitly link existing person; both companies accessible; independent company data retained; duplicate association rejected.
6. No name-based merging, no PII in public website payload, no change to internal-only RLS.
7. Verify group-based matching without losing distinct profiles and separate transaction context.
8. Typecheck, unit and browser tests, staging migration, RLS and data-count reconciliation before production.
