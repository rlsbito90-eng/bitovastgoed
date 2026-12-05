\set ON_ERROR_STOP on
-- Partial source-schema parity rehearsal on the restored synthetic copy only.
-- Apply the verified column contract, never a migration against the real CRM.
begin;
do $guard$
begin
 if current_database()<>'portal_restore_ci'
 or to_regnamespace('bito_portal_private') is null
 or to_regnamespace('bito_connect_auth') is not null
 or not exists(select 1 from bito_portal_private.accounts where identity_subject='fresh-security-regression-fixture' and status='goedgekeurd')
 or exists(select 1 from bito_portal_private.settings where enabled)
 or exists(select 1 from auth.sessions) then
  raise exception 'Unexpected restored synthetic CRM; refuse parity rehearsal';
 end if;
end $guard$;
-- Match the actual enum labels and ordering (metadata review 2026-12-05).
create type public.app_role as enum('admin','medewerker');
create type public.object_status as enum('te_beoordelen','beschikbaar','on_hold','onder_optie','verkocht','ingetrokken','afgevallen');
create type public.document_type as enum('huurovereenkomst','taxatierapport','mjop','asbestinventarisatie','bouwkundig_rapport','energielabel_rapport','informatiememorandum','plattegrond','kadasterbericht','wozbeschikking','jaarrekening_huurder','fotorapport','dd_overzicht','anders');

-- Only fill missing values in the old synthetic skeleton. Inactive/confidential
-- placeholders remain ineligible for publication. Non-null values are not
-- remapped or coerced to hide invalid fixture data.
update public.relaties set bedrijfsnaam='Synthetic placeholder company' where bedrijfsnaam is null;
update public.relatie_contactpersonen set naam=coalesce(naam,'Synthetic placeholder contact'),relatie_id=coalesce(relatie_id,'00000000-0000-4000-8000-000000000011'::uuid) where naam is null or relatie_id is null;
update public.objecten set status='te_beoordelen' where status is null;
update public.object_fotos set object_id=coalesce(object_id,'00000000-0000-4000-8000-000000000014'::uuid),storage_path=coalesce(storage_path,'unpublishable-placeholder.invalid'),updated_at=coalesce(updated_at,now()) where object_id is null or storage_path is null or updated_at is null;
update public.object_documenten set object_id=coalesce(object_id,'00000000-0000-4000-8000-000000000014'::uuid),storage_path=coalesce(storage_path,'unpublishable-placeholder.invalid'),documenttype=coalesce(documenttype,'anders'),vertrouwelijk=coalesce(vertrouwelijk,true),created_at=coalesce(created_at,now()),bestandsnaam=coalesce(bestandsnaam,'unpublishable-placeholder.invalid') where object_id is null or storage_path is null or documenttype is null or vertrouwelijk is null or created_at is null or bestandsnaam is null;
update public.object_pipeline set object_id=coalesce(object_id,'00000000-0000-4000-8000-000000000014'::uuid),relatie_id=coalesce(relatie_id,'00000000-0000-4000-8000-000000000011'::uuid) where object_id is null or relatie_id is null;

-- The old fixture's single column-dependent SELECT policy blocks ALTER TYPE.
-- Assert its exact identity and predicate, then rebind to the native enum
-- inside this rollback-only transaction. No broad policy removal or CASCADE.
do $rebind$
declare
 before_roles text[]; after_roles text[]; dependent_policies integer; baseline_rls boolean;
begin
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='user_roles'
  and policyname='fresh_followup_role_read' and permissive='PERMISSIVE' and cmd='SELECT'
  and roles=array['portal_ci_fresh_followup_executor'::name] and with_check is null
  and qual=$old$(role = ANY (ARRAY['admin'::text, 'medewerker'::text]))$old$) then
  raise exception 'Unexpected synthetic role policy; refuse enum conversion';
 end if;
 select count(distinct p.oid) into dependent_policies
 from pg_policy p join pg_depend d on d.classid='pg_policy'::regclass and d.objid=p.oid
 join pg_attribute a on a.attrelid=d.refobjid and a.attnum=d.refobjsubid
 where d.refclassid='pg_class'::regclass and d.refobjid='public.user_roles'::regclass and a.attname='role';
 if dependent_policies<>1 then raise exception 'Unexpected dependent role policy count';end if;
 -- The older fixture did not enable RLS on user_roles. Test this policy with
 -- RLS actually active on both sides, then restore the original fixture state.
 -- Full native CRM RLS/owner-policy integration remains a separate release gate.
 select relrowsecurity into strict baseline_rls from pg_class where oid='public.user_roles'::regclass;
 if not baseline_rls then execute 'alter table public.user_roles enable row level security';end if;
 execute 'set local role portal_ci_fresh_followup_executor';
 select array_agg(user_id::text||':'||role::text order by user_id,role::text) into before_roles from public.user_roles;
 execute 'reset role';
 if coalesce(cardinality(before_roles),0)<2 then raise exception 'Synthetic policy positive control failed';end if;
 execute 'drop policy fresh_followup_role_read on public.user_roles';
 execute 'alter table public.user_roles alter column role type public.app_role using role::public.app_role';
 execute $ddl$create policy fresh_followup_role_read on public.user_roles for select to portal_ci_fresh_followup_executor using(role in ('admin'::public.app_role,'medewerker'::public.app_role))$ddl$;
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='user_roles'
  and policyname='fresh_followup_role_read' and permissive='PERMISSIVE' and cmd='SELECT'
  and roles=array['portal_ci_fresh_followup_executor'::name] and with_check is null)
 or not exists(select 1 from pg_class where oid='public.user_roles'::regclass and relrowsecurity) then
  raise exception 'Role policy or RLS not retained';
 end if;
 execute 'set local role portal_ci_fresh_followup_executor';
 select array_agg(user_id::text||':'||role::text order by user_id,role::text) into after_roles from public.user_roles;
 execute 'reset role';
 if before_roles is distinct from after_roles then raise exception 'Effective role visibility changed';end if;
 if not baseline_rls then execute 'alter table public.user_roles disable row level security';end if;
 if (select relrowsecurity from pg_class where oid='public.user_roles'::regclass) is distinct from baseline_rls then raise exception 'Original fixture RLS state not restored';end if;
end $rebind$;
select 'PASS: known synthetic role policy rebound to native enum, identical visible roles with RLS enforced, original fixture state restored' as result;
alter table public.objecten alter column status type public.object_status using status::public.object_status,alter column status set not null;
alter table public.object_documenten alter column documenttype type public.document_type using documenttype::public.document_type,
 alter column documenttype set not null,alter column object_id set not null,alter column storage_path set not null,
 alter column vertrouwelijk set not null,alter column created_at set not null,alter column bestandsnaam set not null;
alter table public.object_fotos alter column object_id set not null,alter column storage_path set not null,alter column updated_at set not null;
alter table public.object_pipeline alter column object_id set not null,alter column relatie_id set not null;
alter table public.relatie_contactpersonen alter column relatie_id set not null,alter column naam set not null;
alter table public.relaties alter column bedrijfsnaam set not null;
-- DROP without CASCADE: a real dependency must fail the rehearsal.
alter table public.objecten drop column label;
alter table public.object_documenten drop column label;
alter table public.object_fotos drop column label;
alter table public.object_pipeline drop column label;
alter table public.relatie_contactpersonen drop column label;
alter table public.relaties drop column label;

-- Additional required columns/defaults of CRM write targets, confirmed in
-- read-only metadata. This is not a full provider or CRM schema replica.
alter table public.object_pipeline add column teaser_verstuurd boolean not null default false,
 add column nda_verstuurd boolean not null default false,add column informatie_gedeeld boolean not null default false,
 add column created_at timestamptz not null default now();
alter table public.taken add column updated_at timestamptz not null default now(),
 alter column prioriteit set default 'normaal',alter column status set default 'open';
alter table public.biedingen alter column bieddatum set default current_date,alter column status set default 'concept';

-- Structural assertions: exactly the known differences are now represented.
do $structure$
begin
 if exists(select 1 from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname in ('objecten','object_documenten','object_fotos','object_pipeline','relatie_contactpersonen','relaties') and a.attname='label' and not a.attisdropped) then
  raise exception 'Legacy fixture label survived';
 end if;
 if exists(select 1 from (values
 ('objecten','status','object_status'),('object_documenten','documenttype','document_type'),('user_roles','role','app_role')
 ) v(t,c,typ) where not exists(select 1 from pg_attribute a join pg_class r on r.oid=a.attrelid join pg_namespace n on n.oid=r.relnamespace join pg_type t on t.oid=a.atttypid where n.nspname='public' and r.relname=v.t and a.attname=v.c and t.typname=v.typ and a.attnotnull and not a.attisdropped)) then
  raise exception 'Real enum contract missing';
 end if;
 if exists(select 1 from (values
 ('object_documenten','bestandsnaam'),('object_documenten','created_at'),('object_documenten','object_id'),('object_documenten','storage_path'),('object_documenten','vertrouwelijk'),
 ('object_fotos','object_id'),('object_fotos','storage_path'),('object_fotos','updated_at'),
 ('object_pipeline','object_id'),('object_pipeline','relatie_id'),
 ('relatie_contactpersonen','naam'),('relatie_contactpersonen','relatie_id'),('relaties','bedrijfsnaam')
 ) v(t,c) where not exists(select 1 from pg_attribute a join pg_class r on r.oid=a.attrelid join pg_namespace n on n.oid=r.relnamespace where n.nspname='public' and r.relname=v.t and a.attname=v.c and a.attnotnull and not a.attisdropped)) then
  raise exception 'Actual required column missing';
 end if;
end $structure$;

-- Re-run approved ingress functions with the actual-shaped source columns.
-- All credentials and sessions remain synthetic/closed; SET LOCAL ROLE tests
-- the existing database privileges, not a hosted login.
do $behavior$
declare
 actor constant uuid:='00000000-0000-4000-8000-000000000001';
 foreign_actor constant uuid:='00000000-0000-4000-8000-000000000003';
 obj constant uuid:='00000000-0000-4000-8000-000000000012';
 media_obj constant uuid:='00000000-0000-4000-8000-000000000014';
 issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
 subj constant text:='fresh-security-regression-fixture';
 email constant text:='fresh@example.invalid';
 pub uuid; rev integer; a uuid; relation uuid; command jsonb; receipt jsonb; replay jsonb; workspace jsonb; media_pub uuid; media_rev integer; document_id uuid:=gen_random_uuid(); confidential_id uuid:=gen_random_uuid(); im_id uuid:=gen_random_uuid(); result jsonb;
 before_bids bigint; before_events bigint; before_receipts bigint; before_delivery bigint; before_candidates bigint;
begin
 select id,released_revision into strict pub,rev from bito_portal_private.publications where object_id=obj and status='gepubliceerd';
 select id,relatie_id into strict a,relation from bito_portal_private.accounts where identity_subject=subj and status='goedgekeurd';
 select id,revision into strict media_pub,media_rev from bito_portal_private.publications where object_id=media_obj and status in('concept','gepauzeerd');
 insert into public.object_documenten(id,object_id,storage_path,documenttype,vertrouwelijk,mime_type,bestandsgrootte_bytes,created_at,bestandsnaam) values
 (document_id,media_obj,media_obj::text||'/documenten/strict-floorplan.pdf','plattegrond',false,'application/pdf',100,now(),'strict-floorplan.pdf'),
 (confidential_id,media_obj,media_obj::text||'/documenten/strict-private.pdf','taxatierapport',true,'application/pdf',100,now(),'strict-private.pdf'),
 (im_id,media_obj,media_obj::text||'/documenten/strict-brochure.pdf','informatiememorandum',false,'application/pdf',100,now(),'strict-brochure.pdf');

 execute 'set local role bito_portal_internal_publication';
 workspace:=bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('actie','lezen','objectId',obj));
 if workspace->'concept'->>'status' is distinct from 'gepubliceerd' then raise exception 'Real enum publication read failed';end if;
 begin
  perform bito_portal_private.runtime_internal_publication(foreign_actor,obj,jsonb_build_object('actie','lezen','objectId',obj));
  raise exception 'Non-internal actor accepted';
 exception when insufficient_privilege then null;end;
 execute 'reset role';

 execute 'set local role bito_portal_media_worker';
 result:=bito_portal_private.runtime_media_source(actor,media_pub,media_rev,'document',document_id);
 if result->>'kind' is distinct from 'plattegrond' then raise exception 'Actual document_type floorplan mapping failed';end if;
 if bito_portal_private.runtime_media_source(actor,media_pub,media_rev,'document',confidential_id) is not null
 or bito_portal_private.runtime_media_source(actor,media_pub,media_rev,'document',im_id) is not null then raise exception 'Confidential or IM source leaked';end if;
 execute 'reset role';

 select count(*) into before_bids from public.biedingen;
 select count(*) into before_events from bito_portal_private.interest_events;
 select count(*) into before_receipts from bito_portal_private.bid_receipts;
 select count(*) into before_candidates from public.object_pipeline;
 select count(*) into before_delivery from public.notification_deliveries;
 update bito_portal_private.settings set enabled=true,external_issuer=issuer where singleton;
 execute 'set local role bito_portal_live_access';
 if bito_portal_private.runtime_v1_live_access(issuer,subj,email) is distinct from true
 or bito_portal_private.runtime_v1_live_access(issuer,subj,'wrong@example.invalid') is distinct from false then raise exception 'Actual enum actor gate failed';end if;
 execute 'reset role';
 execute 'set local role bito_portal_offer_reader';
 if bito_portal_private.runtime_v1_offer_detail(issuer,subj,email,pub) is null then raise exception 'Actual-shaped source offer denied';end if;
 execute 'reset role';

 command:=jsonb_build_object('actie','bod','id',pub,'revision',rev,'requestId',gen_random_uuid(),'bevestigd',true,'bod',jsonb_build_object('bedrag',532345,'karakter','formeel','kosten','kk','financiering','geen','dd','ja','geldigTot',((now() at time zone 'Europe/Amsterdam')::date+10)::text,'levering',null,'voorwaarden','Synthetic strict source contract'));
 execute 'set local role bito_portal_action_worker';
 receipt:=bito_portal_private.runtime_v1_action(issuer,subj,email,command);
 replay:=bito_portal_private.runtime_v1_action(issuer,subj,email,command);
 if receipt->>'bewijs' is null or receipt->>'bewijs' is distinct from replay->>'bewijs' then raise exception 'Strict source bid idempotency failed';end if;
 begin
  perform 1 from public.object_pipeline;
  raise exception 'Action transport acquired direct table access';
 exception when insufficient_privilege then null;end;
 execute 'reset role';
 if (select count(*) from public.biedingen)<>before_bids+1
 or (select count(*) from bito_portal_private.interest_events)<>before_events+1
 or (select count(*) from bito_portal_private.bid_receipts)<>before_receipts+1
 or (select count(*) from public.object_pipeline)<>before_candidates
 or (select count(*) from public.notification_deliveries)<>before_delivery then raise exception 'Unexpected duplicate or delivery in strict source rehearsal';end if;
 if not exists(select 1 from bito_portal_private.bid_receipts b join public.biedingen p on p.id=b.bid_id join bito_portal_private.interest_events e on e.bid_request_id=b.request_id join bito_portal_private.interest_followups f on f.event_id=e.id join public.taken t on t.id=f.task_id where b.id=(receipt->>'bewijs')::uuid and b.account_id=a and p.object_id=obj and p.relatie_id=relation and p.bedrag=532345 and t.object_id=obj and t.relatie_id=relation) then raise exception 'Strict source CRM bid/follow-up link missing';end if;
 update bito_portal_private.settings set enabled=false,external_issuer=null where singleton;
 execute 'set local role bito_portal_live_access';
 if bito_portal_private.runtime_v1_live_access(issuer,subj,email) is distinct from false then raise exception 'Strict source kill switch failed';end if;
 execute 'reset role';
end $behavior$;
rollback;
select 'PASS: restored CRM partial schema parity: 3 native enums, 15 required fields, 6 absent labels, typed media, scoped actor, new bid with replay and follow-up; no delivery; rolled back' as result;
