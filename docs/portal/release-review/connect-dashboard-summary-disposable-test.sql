\set ON_ERROR_STOP on
begin;
-- Disposable PostgreSQL instance only. Model production table columns,
-- role membership and gate contracts without copying actual users or data.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create role bito_v3_admin_exec nologin noinherit;
create role bito_v3_admin_login nologin noinherit;
create role bito_v3_seller_exec nologin noinherit;
grant bito_v3_admin_exec to bito_v3_admin_login with inherit false, set true;
create schema bito_portal_private;
create schema seller_v3_review;
grant usage on schema seller_v3_review to bito_v3_admin_exec,bito_v3_admin_login,bito_v3_seller_exec,anon,authenticated,service_role;
create table bito_portal_private.settings(singleton boolean,enabled boolean,external_issuer text);
create table bito_portal_private.accounts(identity_issuer text,status text,relatie_id uuid,contactpersoon_id uuid);
create table bito_portal_private.publications(id uuid,object_id uuid,status text);
create table bito_portal_private.interest_events(id uuid,kind text,publication_id uuid);
create table bito_portal_private.activity_progress(event_id uuid,version int,status text);
create table bito_portal_private.bid_receipts(bid_id uuid,publication_id uuid);
create table bito_portal_private.agreement_template_drafts(template_key text,revision int);
create table bito_portal_private.agreement_template_reviews(template_key text,revision int);
create table public.biedingen(id uuid,status text);
create table seller_v3_review.pilot_control(singleton boolean,internal_admin_enabled boolean,runtime_enabled boolean,external_issuer text);
create table seller_v3_review.accounts(id uuid,issuer text,subject uuid,status text,relation_id uuid,contact_id uuid,verified_email text);
create table seller_v3_review.applications(issuer text,subject uuid);
create table seller_v3_review.intakes(status text);
create table seller_v3_review.releases(id uuid,account_id uuid);
create table seller_v3_review.messages(id uuid,release_id uuid,direction text,sent_at timestamptz);
create function seller_v3_review.internal_admin_open() returns boolean language sql stable security definer set search_path='' as $$
 select session_user::text='bito_v3_admin_login' and current_setting('role',true)='bito_v3_admin_exec'
 and exists(select 1 from seller_v3_review.pilot_control where singleton and internal_admin_enabled)
$$;
create function seller_v3_review.admin_ok(uuid) returns boolean language sql stable set search_path='' as $$
 select seller_v3_review.internal_admin_open() and $1='10000000-0000-4000-8000-000000000001'::uuid
$$;
create function bito_portal_private.runtime_internal_session_exists(uuid,uuid) returns boolean language sql stable set search_path='' as $$
 select $1='10000000-0000-4000-8000-000000000001'::uuid and $2='10000000-0000-4000-8000-000000000002'::uuid
$$;
create function bito_portal_private.contact_is_current(uuid,uuid) returns boolean language sql immutable as $$select $1 is not null and $2 is not null$$;
create function seller_v3_review.contact_ok(uuid,uuid,text) returns boolean language sql immutable as $$select $1 is not null and $2 is not null and $3 is not null$$;
create function seller_v3_review.conversation_scope(uuid,uuid) returns boolean language sql stable as $$
 select exists(select 1 from seller_v3_review.accounts a where a.id=$1 and a.status='approved')
$$;
insert into bito_portal_private.settings values(true,false,'https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1');
insert into seller_v3_review.pilot_control values(true,true,false,'https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1');
\i docs/portal/release-review/connect-dashboard-summary-candidate.sql
do $$
begin
 if has_function_privilege('anon','seller_v3_review.connect_dashboard_summary(uuid,uuid)','EXECUTE') or has_function_privilege('authenticated','seller_v3_review.connect_dashboard_summary(uuid,uuid)','EXECUTE') or has_function_privilege('service_role','seller_v3_review.connect_dashboard_summary(uuid,uuid)','EXECUTE') or has_function_privilege('bito_v3_seller_exec','seller_v3_review.connect_dashboard_summary(uuid,uuid)','EXECUTE') or has_function_privilege('bito_v3_admin_login','seller_v3_review.connect_dashboard_summary(uuid,uuid)','EXECUTE') then raise exception 'Unexpected execution permission';end if;
 if not has_function_privilege('bito_v3_admin_exec','seller_v3_review.connect_dashboard_summary(uuid,uuid)','EXECUTE') or has_table_privilege('bito_v3_admin_exec','bito_portal_private.accounts','SELECT') then raise exception 'Aggregate permission mismatch';end if;
 begin
  perform seller_v3_review.connect_dashboard_summary('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');
  raise exception 'Owner invocation bypassed boundary';
 exception when insufficient_privilege then null;end;
end $$;
set session authorization bito_v3_admin_login;
set role bito_v3_admin_exec;
do $$
declare v jsonb;d jsonb;
begin
 v:=seller_v3_review.connect_dashboard_summary('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');
 if (select count(*) from jsonb_each(v) where value='0'::jsonb)<>19 then raise exception 'Empty snapshot mismatch';end if;
 begin perform seller_v3_review.connect_dashboard_summary('10000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000002');raise exception 'Wrong actor allowed';exception when insufficient_privilege then null;end;
 begin perform seller_v3_review.connect_dashboard_summary('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003');raise exception 'Wrong session allowed';exception when insufficient_privilege then null;end;
end $$;
reset role;
reset session authorization;
insert into bito_portal_private.accounts values
 ('https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1','goedgekeurd','20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002'),
 ('https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1','in_beoordeling',null,null),
 ('https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1','opgeschort',null,null),
 ('https://abcdefghijklmnopqrst.supabase.co/auth/v1','goedgekeurd',null,null);
insert into seller_v3_review.accounts values
 ('30000000-0000-4000-8000-000000000001','https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1','30000000-0000-4000-8000-000000000002','approved','20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','test@example.invalid'),
 ('30000000-0000-4000-8000-000000000003','https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1','30000000-0000-4000-8000-000000000004','suspended',null,null,null);
insert into seller_v3_review.applications values('https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1','30000000-0000-4000-8000-000000000005');
insert into bito_portal_private.publications select gen_random_uuid(),gen_random_uuid(),s from unnest(array['concept','gepubliceerd','gepauzeerd','gearchiveerd']) s;
insert into bito_portal_private.interest_events(id,kind) values('40000000-0000-4000-8000-000000000001','interesse'),('40000000-0000-4000-8000-000000000002','interesse'),('40000000-0000-4000-8000-000000000003','bezichtiging');
insert into bito_portal_private.activity_progress values('40000000-0000-4000-8000-000000000002',1,'ontvangen'),('40000000-0000-4000-8000-000000000002',2,'afgesloten');
insert into public.biedingen values('50000000-0000-4000-8000-000000000001','ontvangen'),('50000000-0000-4000-8000-000000000002','afgewezen'),('50000000-0000-4000-8000-000000000003','ontvangen');
insert into bito_portal_private.bid_receipts(bid_id) values('50000000-0000-4000-8000-000000000001'),('50000000-0000-4000-8000-000000000001'),('50000000-0000-4000-8000-000000000002');
update bito_portal_private.interest_events set publication_id=(select id from bito_portal_private.publications where status='gepubliceerd');
update bito_portal_private.bid_receipts set publication_id=(select id from bito_portal_private.publications where status='gepubliceerd');
insert into seller_v3_review.intakes values('ontvangen'),('verwerkt');
insert into seller_v3_review.releases values('60000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001'),('60000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000001'),('60000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000003');
insert into seller_v3_review.messages values
 (gen_random_uuid(),'60000000-0000-4000-8000-000000000001','bito','2026-01-01'),(gen_random_uuid(),'60000000-0000-4000-8000-000000000001','verkoper','2026-01-02'),
 (gen_random_uuid(),'60000000-0000-4000-8000-000000000002','verkoper','2026-01-01'),(gen_random_uuid(),'60000000-0000-4000-8000-000000000002','bito','2026-01-02'),
 (gen_random_uuid(),'60000000-0000-4000-8000-000000000003','verkoper','2026-01-02');
insert into bito_portal_private.agreement_template_drafts values('reviewed',2),('unreviewed',2),('old_review',2);
insert into bito_portal_private.agreement_template_reviews values('reviewed',2),('old_review',1);
set session authorization bito_v3_admin_login;
set role bito_v3_admin_exec;
do $$
declare v jsonb;d jsonb;
begin
 v:=seller_v3_review.connect_dashboard_summary('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');
 if v <> '{"investors":3,"investorsApproved":1,"investorsPending":1,"investorsActive":0,"sellers":3,"sellersApproved":1,"sellersPending":1,"sellersActive":0,"objects":4,"objectsDraft":1,"objectsPublished":1,"objectsPaused":1,"objectsArchived":1,"intakes":1,"messages":1,"interest":1,"viewings":1,"bids":1,"legal":2}'::jsonb then raise exception 'Non-empty snapshot mismatch: %',v;end if;
 for d in select to_jsonb(m) from unnest(array['objects','objectsDraft','objectsPublished','objectsPaused','objectsArchived','interest','viewings','bids','legal']) m loop
  if (select coalesce(sum((r->>'count')::int),0) from jsonb_array_elements(seller_v3_review.connect_dashboard_drilldown('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002',d#>>'{}',null)->'items') r)<>(v->>(d#>>'{}'))::int then raise exception 'Drilldown total mismatch: %',d;end if;
 end loop;
 begin perform seller_v3_review.connect_dashboard_drilldown('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','illegal',null);raise exception 'Unsupported filter allowed';exception when invalid_parameter_value then null;end;
 begin perform seller_v3_review.connect_dashboard_drilldown('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003','objects',null);raise exception 'Wrong session allowed';exception when insufficient_privilege then null;end;
end $$;
reset role;
reset session authorization;
insert into bito_portal_private.publications select gen_random_uuid(),gen_random_uuid(),'concept' from generate_series(1,101);
set session authorization bito_v3_admin_login;
set role bito_v3_admin_exec;
do $$
declare a jsonb;b jsonb;
begin
 a:=seller_v3_review.connect_dashboard_drilldown('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','objects',null);
 b:=seller_v3_review.connect_dashboard_drilldown('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','objects',a->>'nextCursor');
 if jsonb_array_length(a->'items')<>100 or a->>'nextCursor' is null or jsonb_array_length(b->'items')<>5 or b->>'nextCursor' is not null or exists(select 1 from jsonb_array_elements(a->'items') x join jsonb_array_elements(b->'items') y on x->>'key'=y->>'key') then raise exception 'Cursor pagination mismatch';end if;
end $$;
reset role;
reset session authorization;
update seller_v3_review.pilot_control set internal_admin_enabled=false;
set session authorization bito_v3_admin_login;
set role bito_v3_admin_exec;
do $$
begin
 begin perform seller_v3_review.connect_dashboard_summary('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');raise exception 'Closed gate allowed';exception when insufficient_privilege then null;end;
end $$;
reset role;
reset session authorization;
rollback;
select 'PASS: count-only aggregate, nonempty metrics, role and session denial, closed gate, rollback' as result;
