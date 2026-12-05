\set ON_ERROR_STOP on
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- Actual source column names/types, isolated from existing synthetic portal tests.
create type public.object_status as enum('te_beoordelen','beschikbaar','on_hold','onder_optie','verkocht','ingetrokken','afgevallen');
create type public.document_type as enum('huurovereenkomst','taxatierapport','mjop','asbestinventarisatie','bouwkundig_rapport','energielabel_rapport','informatiememorandum','plattegrond','kadasterbericht','wozbeschikking','jaarrekening_huurder','fotorapport','dd_overzicht','anders');
alter table public.objecten add column status public.object_status not null default 'te_beoordelen',add column is_archived boolean not null default false,add column soft_deleted_at timestamptz,add column intern_vertrouwelijk boolean;
alter table public.relaties add column soft_deleted_at timestamptz;
alter table public.relatie_contactpersonen add column email text;
alter table public.object_fotos add column object_id uuid references public.objecten(id),add column storage_path text,add column is_plattegrond boolean not null default false,add column bestandsgrootte_bytes bigint,add column updated_at timestamptz not null default now();
alter table public.object_documenten add column object_id uuid references public.objecten(id),add column storage_path text,add column documenttype public.document_type not null default 'anders',add column vertrouwelijk boolean not null default true,add column mime_type text,add column bestandsgrootte_bytes bigint,add column created_at timestamptz not null default now(),add column bestandsnaam text not null default '';
