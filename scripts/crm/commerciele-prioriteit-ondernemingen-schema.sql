-- REVIEW CANDIDATE ONLY: no automatic production execution.
-- Four additive columns on existing, internal-RLS tables; no new endpoints or grants.
-- Generate the formal Supabase migration through its CLI before release.
-- A volatile UUID default assigns an independent UUID to each existing row without
-- firing UPDATE triggers (and therefore without rewriting CRM contact timestamps).
alter table public.objecten add column commerciele_prioriteit text not null default 'normaal'
  constraint objecten_commerciele_prioriteit_check check (commerciele_prioriteit in ('hoog','normaal','laag'));
alter table public.object_pipeline add column commerciele_prioriteit text
  constraint object_pipeline_commerciele_prioriteit_check check (commerciele_prioriteit in ('hoog','normaal','laag'));
alter table public.relaties add column handelsnamen text[] not null default '{}'::text[]
  constraint relaties_handelsnamen_no_null_elements check (array_position(handelsnamen,null) is null);
alter table public.relatie_contactpersonen add column persoon_id uuid not null default gen_random_uuid();
alter table public.relatie_contactpersonen add constraint relatie_contactpersonen_relatie_persoon_unique unique (relatie_id,persoon_id);
create index relatie_contactpersonen_persoon_idx on public.relatie_contactpersonen(persoon_id);
