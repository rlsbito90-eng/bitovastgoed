-- CLOSED permanent installation. Owner authorization and successful validation required.
-- Exact accepted transaction body from rollback package; all four roles remain NOLOGIN.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
-- Exact live baseline observed on 10 December 2026. A change aborts; do not bypass.
DO $preflight$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR current_setting('server_version_num')::integer/10000<>17
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND NOT rolsuper AND rolcreaterole AND rolbypassrls)
 OR (SELECT count(*) FROM bito_portal_private.settings)<>1
 OR EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE enabled IS DISTINCT FROM false OR external_issuer IS NOT NULL)
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts) OR EXISTS(SELECT 1 FROM bito_portal_private.pilot_legal_evidence)
 OR (SELECT count(*) FROM pg_roles WHERE left(rolname::text,12)='bito_portal_' AND rolcanlogin)<>7
 OR (SELECT count(*) FROM pg_roles WHERE rolname LIKE 'bito_portal_v2_%' AND rolcanlogin)<>7
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='bito_portal_private' AND c.relkind='r')<>48
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('bito_connect_exec_brokerage_reader','bito_connect_exec_brokerage_writer','bito_portal_brokerage_read','bito_portal_brokerage_write'))
 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='bito_portal_private' AND c.relname LIKE 'brokerage%')
 OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private' AND p.proname LIKE '%brokerage%')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND (has_schema_privilege(oid,'bito_portal_private','USAGE') OR has_schema_privilege(oid,'bito_portal_private','CREATE')))
 OR EXISTS(SELECT 1 FROM pg_default_acl d WHERE d.defaclrole=(SELECT oid FROM pg_roles WHERE rolname='postgres') AND (d.defaclnamespace=0 OR d.defaclnamespace='bito_portal_private'::regnamespace))
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('public.objecten'::regclass,'public.relaties'::regclass,'public.deals'::regclass,'public.biedingen'::regclass,'public.user_roles'::regclass) AND relrowsecurity AND NOT relforcerowsecurity AND pg_get_userbyid(relowner)='postgres')<>5
 OR (SELECT md5(string_agg(to_jsonb(p)::text,E'\n' ORDER BY tablename,policyname)) FROM pg_policies p WHERE schemaname='public' AND tablename IN ('objecten','relaties','deals','biedingen','user_roles')) IS DISTINCT FROM 'a7e470ab5a3ef0d05c86ed06363ad9a0'
 OR (SELECT md5(string_agg(c.relname||':'||coalesce(c.relacl::text,'NULL')||':'||coalesce((SELECT string_agg(a.attname||':'||a.attacl::text,',' ORDER BY a.attname) FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attacl IS NOT NULL),'NONE'),E'\n' ORDER BY c.relname)) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN ('objecten','relaties','deals','biedingen','user_roles')) IS DISTINCT FROM 'e7048e608aecf50f5de67f36f8513a40'
 THEN RAISE EXCEPTION 'Brokerage live baseline changed or wrong target'; END IF;
END $preflight$;
create table bito_portal_private.brokerage_streams(
 id uuid primary key default gen_random_uuid(),
 object_id uuid not null references public.objecten(id),
 payer_id uuid not null references public.relaties(id),
 payer_side text not null check(payer_side in ('koper','verkoper')),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 unique(object_id,payer_id,payer_side)
);
create table bito_portal_private.brokerage_revisions(
 stream_id uuid not null references bito_portal_private.brokerage_streams(id),
 revision integer not null check(revision between 1 and 2147483646),
 status text not null check(status in ('concept','voorgesteld','akkoord_gecontroleerd','ingetrokken')),
 basis_kind text not null check(basis_kind in ('vraagprijs','bod','overeengekomen_koopsom','vast_bedrag','maatwerk')),
 basis_cents bigint check(basis_cents between 1 and 100000000000000),
 basis_description text not null check(length(trim(basis_description)) between 1 and 1000),
 rate_bp integer check(rate_bp between 1 and 10000),
 fixed_cents bigint check(fixed_cents between 1 and 100000000000000),
 gross_cents bigint generated always as (case when rate_bp is not null then round(basis_cents::numeric*rate_bp/10000)::bigint else fixed_cents end) stored,
 bito_share_bp integer not null check(bito_share_bp between 0 and 10000),
 partner_allocations jsonb not null default '[]'::jsonb check(jsonb_typeof(partner_allocations)='array' and jsonb_array_length(partner_allocations)<=20),
 bid_id uuid references public.biedingen(id),
 deal_id uuid references public.deals(id),
 exact_terms text check(length(trim(exact_terms)) between 1 and 12000),
 evidence_reference text check(length(trim(evidence_reference)) between 1 and 500),
 change_reason text not null check(length(trim(change_reason)) between 1 and 1000),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 primary key(stream_id,revision),
 check((rate_bp is not null and basis_cents is not null and fixed_cents is null and basis_kind<>'vast_bedrag') or (rate_bp is null and fixed_cents is not null and basis_cents is null and basis_kind='vast_bedrag')),
 check(basis_kind<>'bod' or bid_id is not null),
 check(status<>'akkoord_gecontroleerd' or (exact_terms is not null and evidence_reference is not null and basis_kind<>'vraagprijs')),
 check(status<>'concept' or evidence_reference is null)
);
-- Serialize revisions per stream. No direct writes granted to any app role.
create function bito_portal_private.check_brokerage_revision() returns trigger
 language plpgsql set search_path=pg_catalog as $fn$
declare s bito_portal_private.brokerage_streams%rowtype;
 prior bito_portal_private.brokerage_revisions%rowtype;
 item jsonb; partner uuid; seen uuid[]:=array[]::uuid[]; total integer:=new.bito_share_bp; share integer;
begin
 -- Transaction advisory lock serializes revisions without granting UPDATE on history.
 perform pg_advisory_xact_lock(hashtextextended(new.stream_id::text, 78219));
 select * into strict s from bito_portal_private.brokerage_streams where id=new.stream_id;
 if not exists(select 1 from public.objecten where id=s.object_id and soft_deleted_at is null and not is_archived)
 or not exists(select 1 from public.relaties where id=s.payer_id and soft_deleted_at is null)
 then raise exception 'Inactive object or payer' using errcode='23514';end if;
 select * into prior from bito_portal_private.brokerage_revisions where stream_id=s.id order by revision desc limit 1;
 if new.revision<>coalesce(prior.revision,0)+1 or (prior.revision is null and new.status<>'concept')
 or (prior.status='ingetrokken') or (prior.status='akkoord_gecontroleerd' and new.status not in ('concept','ingetrokken'))
 or (new.status='akkoord_gecontroleerd' and prior.status is distinct from 'voorgesteld')
 then raise exception 'Invalid revision transition' using errcode='23514';end if;
 -- A checked agreement must match the proposal byte-for-byte, not a silently changed offer.
 if new.status='akkoord_gecontroleerd' and
 (new.basis_kind,new.basis_cents,new.basis_description,new.rate_bp,new.fixed_cents,new.bito_share_bp,new.partner_allocations,new.bid_id,new.deal_id,new.exact_terms)
 is distinct from
 (prior.basis_kind,prior.basis_cents,prior.basis_description,prior.rate_bp,prior.fixed_cents,prior.bito_share_bp,prior.partner_allocations,prior.bid_id,prior.deal_id,prior.exact_terms)
 then raise exception 'Agreement differs from proposal' using errcode='23514';end if;
 if new.bid_id is not null and not exists(select 1 from public.biedingen b where b.id=new.bid_id and b.object_id=s.object_id and b.currency='EUR' and (s.payer_side<>'koper' or b.relatie_id=s.payer_id) and (new.deal_id is null or b.deal_id=new.deal_id) and (new.basis_kind<>'bod' or b.bedrag::numeric*100=new.basis_cents))
 then raise exception 'Wrong bid scope or basis' using errcode='23514';end if;
 if new.deal_id is not null and not exists(select 1 from public.deals d where d.id=new.deal_id and d.object_id=s.object_id and d.soft_deleted_at is null and not d.is_archived and (s.payer_side<>'koper' or d.relatie_id=s.payer_id))
 then raise exception 'Wrong deal scope' using errcode='23514';end if;
 for item in select value from jsonb_array_elements(new.partner_allocations) loop
  if jsonb_typeof(item)<>'object' or (select count(*) from jsonb_object_keys(item))<>2 or not(item ?& array['relationId','shareBp'])
  or jsonb_typeof(item->'relationId') is distinct from 'string' or jsonb_typeof(item->'shareBp') is distinct from 'number'
  or item->>'relationId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or item->>'shareBp' !~ '^[0-9]{1,5}$'
  then raise exception 'Invalid partner allocation' using errcode='23514';end if;
  partner:=(item->>'relationId')::uuid;share:=(item->>'shareBp')::integer;
  if partner=any(seen) or share not between 1 and 10000 or not exists(select 1 from public.relaties where id=partner and soft_deleted_at is null)
  then raise exception 'Duplicate or inactive partner' using errcode='23514';end if;
  seen:=array_append(seen,partner);total:=total+share;
 end loop;
 if total<>10000 then raise exception 'Shares must total 100 percent' using errcode='23514';end if;
 return new;
end $fn$;
create function bito_portal_private.reject_brokerage_mutation() returns trigger
 language plpgsql set search_path=pg_catalog as $fn$
begin raise exception 'Append-only brokerage register' using errcode='55000';end $fn$;
create trigger brokerage_revision_scope before insert on bito_portal_private.brokerage_revisions for each row execute function bito_portal_private.check_brokerage_revision();
create trigger brokerage_stream_immutable before update or delete on bito_portal_private.brokerage_streams for each row execute function bito_portal_private.reject_brokerage_mutation();
create trigger brokerage_revision_immutable before update or delete on bito_portal_private.brokerage_revisions for each row execute function bito_portal_private.reject_brokerage_mutation();
alter table bito_portal_private.brokerage_streams enable row level security;
alter table bito_portal_private.brokerage_streams force row level security;
alter table bito_portal_private.brokerage_revisions enable row level security;
alter table bito_portal_private.brokerage_revisions force row level security;
revoke all on bito_portal_private.brokerage_streams,bito_portal_private.brokerage_revisions from public,anon,authenticated,service_role;
revoke all on function bito_portal_private.check_brokerage_revision(),bito_portal_private.reject_brokerage_mutation() from public,anon,authenticated,service_role;

SET LOCAL createrole_self_grant = '';
create role bito_connect_exec_brokerage_reader nologin noinherit nosuperuser nobypassrls;
create role bito_connect_exec_brokerage_writer nologin noinherit nosuperuser nobypassrls;
create role bito_portal_brokerage_read nologin noinherit nosuperuser nobypassrls;
create role bito_portal_brokerage_write nologin noinherit nosuperuser nobypassrls;
-- PostgreSQL 17 automatically grants ADMIN (without SET/INHERIT) to the
-- creator. A separate self-grant must not regrant ADMIN to that creator.
grant bito_connect_exec_brokerage_reader,bito_connect_exec_brokerage_writer to current_user with admin false, inherit false, set true granted by current_user;
grant create on schema bito_portal_private to bito_connect_exec_brokerage_reader,bito_connect_exec_brokerage_writer;
grant usage on schema bito_portal_private to bito_connect_exec_brokerage_reader,bito_connect_exec_brokerage_writer,bito_portal_brokerage_read,bito_portal_brokerage_write;
grant usage on schema public to bito_connect_exec_brokerage_reader,bito_connect_exec_brokerage_writer;
grant select(user_id,role) on public.user_roles to bito_connect_exec_brokerage_reader,bito_connect_exec_brokerage_writer;
grant select(id,soft_deleted_at,is_archived) on public.objecten to bito_connect_exec_brokerage_reader,bito_connect_exec_brokerage_writer;
grant select(id,soft_deleted_at) on public.relaties to bito_connect_exec_brokerage_writer;
grant select(id,object_id,relatie_id,deal_id,currency,bedrag) on public.biedingen to bito_connect_exec_brokerage_writer;
grant select(id,object_id,relatie_id,soft_deleted_at,is_archived) on public.deals to bito_connect_exec_brokerage_writer;
-- Explicit source RLS policies are required on the real CRM tables. Column
-- grants above remain narrower than a table-wide SELECT. Only internal
-- executors, never a transport or the browser, receive these policies.
create policy brokerage_review_admin_source on public.user_roles for select to bito_connect_exec_brokerage_reader,bito_connect_exec_brokerage_writer using(role='admin'::public.app_role);
create policy brokerage_review_object_source on public.objecten for select to bito_connect_exec_brokerage_reader,bito_connect_exec_brokerage_writer using(soft_deleted_at is null);
create policy brokerage_review_relation_source on public.relaties for select to bito_connect_exec_brokerage_reader,bito_connect_exec_brokerage_writer using(soft_deleted_at is null);
create policy brokerage_review_deal_source on public.deals for select to bito_connect_exec_brokerage_reader,bito_connect_exec_brokerage_writer using(soft_deleted_at is null);
create policy brokerage_review_bid_source on public.biedingen for select to bito_connect_exec_brokerage_reader,bito_connect_exec_brokerage_writer using(currency='EUR');
grant select on bito_portal_private.brokerage_streams,bito_portal_private.brokerage_revisions to bito_connect_exec_brokerage_reader,bito_connect_exec_brokerage_writer;
grant insert on bito_portal_private.brokerage_streams,bito_portal_private.brokerage_revisions to bito_connect_exec_brokerage_writer;
create policy brokerage_review_select_stream on bito_portal_private.brokerage_streams for select to bito_connect_exec_brokerage_reader,bito_connect_exec_brokerage_writer using(true);
create policy brokerage_review_select_revision on bito_portal_private.brokerage_revisions for select to bito_connect_exec_brokerage_reader,bito_connect_exec_brokerage_writer using(true);
create policy brokerage_review_insert_stream on bito_portal_private.brokerage_streams for insert to bito_connect_exec_brokerage_writer with check(true);
create policy brokerage_review_insert_revision on bito_portal_private.brokerage_revisions for insert to bito_connect_exec_brokerage_writer with check(true);
-- Actor argument MUST come from a verified internal session in a future server.
-- These private facades are not callable from a browser or external portal.
create function bito_portal_private.review_brokerage_history(p_actor uuid,p_object uuid,p_stream uuid,p_before integer)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $fn$
begin
 if p_actor is null or not exists(select 1 from public.user_roles where user_id=p_actor and role::text='admin')
 or p_object is null or not exists(select 1 from public.objecten where id=p_object and soft_deleted_at is null)
 or p_stream is null or not exists(select 1 from bito_portal_private.brokerage_streams where id=p_stream and object_id=p_object)
 or (p_before is not null and p_before<1) then raise exception 'Brokerage access denied' using errcode='42501';end if;
 return (select coalesce(jsonb_agg(to_jsonb(r) order by r.revision desc),'[]'::jsonb) from
 (select * from bito_portal_private.brokerage_revisions where stream_id=p_stream and (p_before is null or revision<p_before) order by revision desc limit 50) r);
end $fn$;
create function bito_portal_private.review_brokerage_list(p_actor uuid,p_object uuid,p_after uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $fn$
begin
 if p_actor is null or not exists(select 1 from public.user_roles where user_id=p_actor and role::text='admin')
 or p_object is null or not exists(select 1 from public.objecten where id=p_object and soft_deleted_at is null)
 then raise exception 'Brokerage access denied' using errcode='42501';end if;
 return (select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]'::jsonb) from
 (select s.id,s.object_id,s.payer_id,s.payer_side,r.revision,r.status,r.gross_cents,r.bito_share_bp
 from bito_portal_private.brokerage_streams s
 join lateral(select revision,status,gross_cents,bito_share_bp from bito_portal_private.brokerage_revisions where stream_id=s.id order by revision desc limit 1) r on true
 where s.object_id=p_object and (p_after is null or s.id>p_after) order by s.id limit 50) x);
end $fn$;
create function bito_portal_private.review_brokerage_append(p_actor uuid,p_object uuid,p_stream uuid,p_payer uuid,p_side text,p_expected integer,p_payload jsonb)
returns jsonb language plpgsql volatile security definer set search_path=pg_catalog as $fn$
declare sid uuid; actual integer; nextrev integer; q record;
begin
 if p_actor is null or not exists(select 1 from public.user_roles where user_id=p_actor and role::text='admin')
 or p_object is null or not exists(select 1 from public.objecten where id=p_object and soft_deleted_at is null and not is_archived)
 or p_payer is null or not exists(select 1 from public.relaties where id=p_payer and soft_deleted_at is null)
 or p_side is null or p_side not in ('koper','verkoper') then raise exception 'Brokerage access denied' using errcode='42501';end if;
 if p_expected is null or p_expected not between 0 and 2147483645 or jsonb_typeof(p_payload) is distinct from 'object'
 then raise exception 'Invalid command' using errcode='22023';end if;
 if (select count(*) from jsonb_object_keys(p_payload))<>13
 or not(p_payload ?& array['status','basis_kind','basis_cents','basis_description','rate_bp','fixed_cents','bito_share_bp','partner_allocations','bid_id','deal_id','exact_terms','evidence_reference','change_reason'])
 then raise exception 'Invalid command fields' using errcode='22023';end if;
 if exists(select 1 from jsonb_each(p_payload) j where
 (j.key in ('basis_cents','rate_bp','fixed_cents','bito_share_bp') and jsonb_typeof(j.value) not in ('number','null'))
 or (j.key not in ('basis_cents','rate_bp','fixed_cents','bito_share_bp','partner_allocations') and jsonb_typeof(j.value) not in ('string','null')))
 or jsonb_typeof(p_payload->'partner_allocations') is distinct from 'array'
 then raise exception 'Invalid command types' using errcode='22023';end if;
 select * into q from jsonb_to_record(p_payload) as x(status text,basis_kind text,basis_cents bigint,basis_description text,rate_bp integer,fixed_cents bigint,bito_share_bp integer,partner_allocations jsonb,bid_id uuid,deal_id uuid,exact_terms text,evidence_reference text,change_reason text);
 if p_stream is null then
  if p_expected<>0 or q.status is distinct from 'concept' then raise exception 'New stream requires concept' using errcode='22023';end if;
  insert into bito_portal_private.brokerage_streams(object_id,payer_id,payer_side,created_by) values(p_object,p_payer,p_side,p_actor) returning id into sid;
 else
  sid:=p_stream;
  perform pg_advisory_xact_lock(hashtextextended(sid::text,78219));
  if not exists(select 1 from bito_portal_private.brokerage_streams where id=sid and object_id=p_object and payer_id=p_payer and payer_side=p_side) then raise exception 'Brokerage scope mismatch' using errcode='42501';end if;
  -- Hold amendments and termination of checked legal agreements until a separate reviewed policy exists.
  if exists(select 1 from bito_portal_private.brokerage_revisions where stream_id=sid and status='akkoord_gecontroleerd') then raise exception 'Checked agreement locked for review' using errcode='55000';end if;
 end if;
 select coalesce(max(revision),0) into actual from bito_portal_private.brokerage_revisions where stream_id=sid;
 if actual<>p_expected then raise exception 'Revision conflict' using errcode='40001';end if;
 if q.status in ('voorgesteld','akkoord_gecontroleerd') and (q.exact_terms is null or length(trim(q.exact_terms))=0) then raise exception 'Exact terms required' using errcode='23514';end if;
 nextrev:=actual+1;
 insert into bito_portal_private.brokerage_revisions(stream_id,revision,status,basis_kind,basis_cents,basis_description,rate_bp,fixed_cents,bito_share_bp,partner_allocations,bid_id,deal_id,exact_terms,evidence_reference,change_reason,created_by)
 values(sid,nextrev,q.status,q.basis_kind,q.basis_cents,q.basis_description,q.rate_bp,q.fixed_cents,q.bito_share_bp,q.partner_allocations,q.bid_id,q.deal_id,q.exact_terms,q.evidence_reference,q.change_reason,p_actor);
 return jsonb_build_object('streamId',sid,'revision',nextrev);
end $fn$;
alter function bito_portal_private.review_brokerage_history(uuid,uuid,uuid,integer) owner to bito_connect_exec_brokerage_reader;
alter function bito_portal_private.review_brokerage_list(uuid,uuid,uuid) owner to bito_connect_exec_brokerage_reader;
alter function bito_portal_private.review_brokerage_append(uuid,uuid,uuid,uuid,text,integer,jsonb) owner to bito_connect_exec_brokerage_writer;
-- Apply ACLs as the actual function owners, not by implicit inheritance.
SET LOCAL ROLE bito_connect_exec_brokerage_reader;
revoke all on function bito_portal_private.review_brokerage_history(uuid,uuid,uuid,integer),bito_portal_private.review_brokerage_list(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function bito_portal_private.review_brokerage_history(uuid,uuid,uuid,integer),bito_portal_private.review_brokerage_list(uuid,uuid,uuid) to bito_portal_brokerage_read;
RESET ROLE;
SET LOCAL ROLE bito_connect_exec_brokerage_writer;
revoke all on function bito_portal_private.review_brokerage_append(uuid,uuid,uuid,uuid,text,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function bito_portal_private.review_brokerage_append(uuid,uuid,uuid,uuid,text,integer,jsonb) to bito_portal_brokerage_write;
RESET ROLE;

grant select(id,object_id,soft_deleted_at) on public.deals to bito_connect_exec_brokerage_reader;
grant select(id,object_id,currency) on public.biedingen to bito_connect_exec_brokerage_reader;
grant select(id,soft_deleted_at) on public.relaties to bito_connect_exec_brokerage_reader;
create function bito_portal_private.review_brokerage_linked(p_actor uuid,p_scope text,p_target uuid,p_object uuid,p_after uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $fn$
begin
 if p_actor is null or not exists(select 1 from public.user_roles where user_id=p_actor and role::text='admin')
 or p_target is null or p_scope is null or p_scope not in ('deal','bod','relatie')
 or (p_scope='relatie' and (p_object is not null or not exists(select 1 from public.relaties where id=p_target and soft_deleted_at is null)))
 or (p_scope='deal' and (p_object is null or not exists(select 1 from public.deals where id=p_target and object_id=p_object and soft_deleted_at is null)))
 or (p_scope='bod' and (p_object is null or not exists(select 1 from public.biedingen where id=p_target and object_id=p_object and currency='EUR')))
 then raise exception 'Brokerage linked access denied' using errcode='42501';end if;
 return (select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]'::jsonb) from (
 select s.id,s.object_id,s.payer_id,s.payer_side,r.revision,r.status,r.gross_cents,r.bito_share_bp,r.bid_id,r.deal_id,
 case when p_scope='relatie' then (select (j->>'shareBp')::integer from jsonb_array_elements(r.partner_allocations) j where j->>'relationId'=p_target::text) else null end as partner_share_bp
 from bito_portal_private.brokerage_streams s
 join public.objecten o on o.id=s.object_id and o.soft_deleted_at is null
 join lateral(select revision,status,gross_cents,bito_share_bp,bid_id,deal_id,partner_allocations from bito_portal_private.brokerage_revisions where stream_id=s.id order by revision desc limit 1) r on true
 where (p_after is null or s.id>p_after) and
 ((p_scope='deal' and s.object_id=p_object and r.deal_id=p_target)
 or (p_scope='bod' and s.object_id=p_object and r.bid_id=p_target)
 or (p_scope='relatie' and (s.payer_id=p_target or exists(select 1 from jsonb_array_elements(r.partner_allocations) j where j->>'relationId'=p_target::text))))
 order by s.id limit 50) x);
end $fn$;
alter function bito_portal_private.review_brokerage_linked(uuid,text,uuid,uuid,uuid) owner to bito_connect_exec_brokerage_reader;
SET LOCAL ROLE bito_connect_exec_brokerage_reader;
revoke all on function bito_portal_private.review_brokerage_linked(uuid,text,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function bito_portal_private.review_brokerage_linked(uuid,text,uuid,uuid,uuid) to bito_portal_brokerage_read;
RESET ROLE;

-- Closed installation: no role login, no credentials. Keep only the installer
-- ADMIN membership PostgreSQL grants to a non-superuser role creator. Remove
-- SET and INHERIT ability, do not revoke its last administrative grant.
revoke create on schema bito_portal_private from bito_connect_exec_brokerage_reader,bito_connect_exec_brokerage_writer;
-- Revoke only the separate temporary self-grant, not the bootstrap ADMIN grant.
revoke bito_connect_exec_brokerage_reader,bito_connect_exec_brokerage_writer from current_user granted by current_user;
DO $verify$ BEGIN
 IF (SELECT count(*) FROM bito_portal_private.settings)<>1 OR EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE enabled IS DISTINCT FROM false OR external_issuer IS NOT NULL)
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts) OR EXISTS(SELECT 1 FROM bito_portal_private.pilot_legal_evidence)
 OR (SELECT count(*) FROM pg_roles WHERE left(rolname::text,12)='bito_portal_' AND rolcanlogin)<>7
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('bito_portal_private.brokerage_streams'::regclass,'bito_portal_private.brokerage_revisions'::regclass) AND relrowsecurity AND relforcerowsecurity)<>2
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_streams) OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_revisions)
 OR (SELECT count(*) FROM pg_roles WHERE rolname IN ('bito_connect_exec_brokerage_reader','bito_connect_exec_brokerage_writer','bito_portal_brokerage_read','bito_portal_brokerage_write') AND NOT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication AND NOT has_schema_privilege(oid,'bito_portal_private','CREATE'))<>4
 OR EXISTS(SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.roleid WHERE r.rolname IN ('bito_connect_exec_brokerage_reader','bito_connect_exec_brokerage_writer','bito_portal_brokerage_read','bito_portal_brokerage_write') AND (pg_get_userbyid(m.member)<>'postgres' OR NOT m.admin_option OR m.set_option OR m.inherit_option))
 OR EXISTS(SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname IN ('bito_connect_exec_brokerage_reader','bito_connect_exec_brokerage_writer','bito_portal_brokerage_read','bito_portal_brokerage_write'))
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND policyname LIKE 'brokerage_review_%_source')<>5
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='bito_portal_private' AND tablename IN ('brokerage_streams','brokerage_revisions'))<>4
 OR (SELECT md5(string_agg(to_jsonb(p)::text,E'\n' ORDER BY tablename,policyname)) FROM pg_policies p WHERE schemaname='public' AND tablename IN ('objecten','relaties','deals','biedingen','user_roles') AND policyname NOT LIKE 'brokerage_review_%_source') IS DISTINCT FROM 'a7e470ab5a3ef0d05c86ed06363ad9a0'
 THEN RAISE EXCEPTION 'Brokerage closed-state verification failed';END IF;
 IF EXISTS(SELECT 1 FROM pg_roles r CROSS JOIN (VALUES('bito_portal_private.brokerage_streams'),('bito_portal_private.brokerage_revisions')) t(tbl)
 WHERE (r.rolname IN ('anon','authenticated','service_role','bito_portal_brokerage_read','bito_portal_brokerage_write') OR (left(r.rolname::text,12)='bito_portal_' AND r.rolcanlogin))
 AND (has_table_privilege(r.oid,t.tbl,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege(r.oid,t.tbl,'SELECT,INSERT,UPDATE,REFERENCES')))
 THEN RAISE EXCEPTION 'Unexpected register data rights'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles r CROSS JOIN (VALUES('public.objecten'),('public.relaties'),('public.deals'),('public.biedingen'),('public.user_roles')) t(tbl)
 WHERE r.rolname IN ('bito_connect_exec_brokerage_reader','bito_connect_exec_brokerage_writer','bito_portal_brokerage_read','bito_portal_brokerage_write')
 AND (has_table_privilege(r.oid,t.tbl,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') OR (r.rolname IN ('bito_portal_brokerage_read','bito_portal_brokerage_write') AND has_any_column_privilege(r.oid,t.tbl,'SELECT,INSERT,UPDATE,REFERENCES'))))
 THEN RAISE EXCEPTION 'Unexpected source rights';END IF;
 IF EXISTS(SELECT 1 FROM pg_roles r CROSS JOIN (VALUES('bito_portal_private.brokerage_streams'),('bito_portal_private.brokerage_revisions')) t(tbl)
 WHERE r.rolname IN ('bito_connect_exec_brokerage_reader','bito_connect_exec_brokerage_writer') AND has_table_privilege(r.oid,t.tbl,'UPDATE,DELETE,TRUNCATE'))
 THEN RAISE EXCEPTION 'History mutation rights';END IF;
 IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private' AND p.proname IN ('review_brokerage_list','review_brokerage_history','review_brokerage_linked','review_brokerage_append') AND p.prosecdef AND p.proconfig=ARRAY['search_path=pg_catalog'] AND pg_get_userbyid(p.proowner)=CASE WHEN p.proname='review_brokerage_append' THEN 'bito_connect_exec_brokerage_writer' ELSE 'bito_connect_exec_brokerage_reader' END)<>4
 THEN RAISE EXCEPTION 'Unexpected facade owner';END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE n.nspname='bito_portal_private' AND p.proname IN ('review_brokerage_list','review_brokerage_history','review_brokerage_linked','review_brokerage_append') AND a.privilege_type='EXECUTE' AND a.grantee<>p.proowner AND a.grantee<>(SELECT oid FROM pg_roles WHERE rolname=CASE WHEN p.proname='review_brokerage_append' THEN 'bito_portal_brokerage_write' ELSE 'bito_portal_brokerage_read' END))
 OR NOT has_function_privilege('bito_portal_brokerage_read','bito_portal_private.review_brokerage_list(uuid,uuid,uuid)','EXECUTE')
 OR NOT has_function_privilege('bito_portal_brokerage_read','bito_portal_private.review_brokerage_history(uuid,uuid,uuid,integer)','EXECUTE')
 OR NOT has_function_privilege('bito_portal_brokerage_read','bito_portal_private.review_brokerage_linked(uuid,text,uuid,uuid,uuid)','EXECUTE')
 OR NOT has_function_privilege('bito_portal_brokerage_write','bito_portal_private.review_brokerage_append(uuid,uuid,uuid,uuid,text,integer,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected facade execute rights';END IF;
END $verify$;
COMMIT;
SELECT 'BROKERAGE_CLOSED_INSTALL_COMMITTED' AS result;
