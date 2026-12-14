-- Representative central CRM object shape checked against production column metadata, not live DDL.
create type public.intake_ci_asset as enum('wonen','winkels','bedrijfshallen','logistiek','industrieel','kantoren','hotels','zorgvastgoed','mixed_use','ontwikkellocatie');
create type public.intake_ci_verhuur as enum('verhuurd','leeg','gedeeltelijk');
alter table public.objecten alter column id set default gen_random_uuid(),add column objectnaam text not null default 'Fictief bestaand object',add column adres text,add column postcode text,add column plaats text,add column type_vastgoed public.intake_ci_asset not null default 'wonen',add column status text not null default 'te_beoordelen',add column aanbiedingswijze text not null default 'off_market',add column anoniem boolean not null default true,add column vraagprijs bigint,add column huurinkomsten bigint,add column oppervlakte numeric,add column verhuurstatus public.intake_ci_verhuur,add column bron text,add column interne_opmerkingen text,add column aangemaakt_door uuid,add column is_portefeuille boolean not null default false,add column transformatiepotentie boolean;
update public.objecten set adres='Teststraat 1 A',postcode='1234 AB',plaats='Fictieve plaats' where id='30000000-0000-4000-8000-000000000001';
alter table public.relaties alter column id set default gen_random_uuid(),add column email text,add column telefoon text,add column contactpersoon text,add column bron_relatie text,add column aangemaakt_door uuid;
alter table public.relatie_contactpersonen alter column id set default gen_random_uuid(),add column telefoon text,add column is_primair boolean not null default false;
\ir seller-intake-rehearsal.sql
\ir seller-intake-notifications-rehearsal.sql

\ir seller-intake-files-rehearsal.sql
