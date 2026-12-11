-- CLOSED permanent hardening candidate. Requires successful package validation and separate owner authorization.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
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
DO $inventory$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='bito_portal_private' AND c.relkind='r')<>50
 OR (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private' AND p.proname LIKE '%brokerage%')<>6
 OR (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN ('bito_portal_private.brokerage_streams'::regclass,'bito_portal_private.brokerage_revisions'::regclass))<>3
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND (has_schema_privilege(oid,'bito_portal_private','USAGE') OR has_schema_privilege(oid,'bito_portal_private','CREATE')))
 THEN RAISE EXCEPTION 'Installed register inventory mismatch';END IF;
END $inventory$;

DO $exact$ BEGIN
 IF (SELECT prosrc FROM pg_proc WHERE oid='bito_portal_private.review_brokerage_append(uuid,uuid,uuid,uuid,text,integer,jsonb)'::regprocedure) IS DISTINCT FROM $expected$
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
end $expected$
 THEN RAISE EXCEPTION 'Unexpected brokerage append source';END IF;
END $exact$;

DO $installer$ BEGIN
 IF current_setting('server_version_num')::integer/10000<>17 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND NOT rolsuper AND rolcreaterole AND rolbypassrls)
 THEN RAISE EXCEPTION 'Wrong installer';END IF;
END $installer$;
-- No login or credential is created. Expire the disabled transports explicitly.
ALTER ROLE bito_portal_brokerage_read NOLOGIN CONNECTION LIMIT 2 PASSWORD NULL VALID UNTIL '2000-01-01 00:00:00+00';
ALTER ROLE bito_portal_brokerage_write NOLOGIN CONNECTION LIMIT 2 PASSWORD NULL VALID UNTIL '2000-01-01 00:00:00+00';
-- PostgreSQL 17: separate temporary SET grant, then remove it exactly.
GRANT bito_connect_exec_brokerage_writer TO current_user WITH ADMIN FALSE, INHERIT FALSE, SET TRUE GRANTED BY current_user;
GRANT CREATE ON SCHEMA bito_portal_private TO bito_connect_exec_brokerage_writer;
SET LOCAL ROLE bito_connect_exec_brokerage_writer;
create or replace function bito_portal_private.review_brokerage_append(p_actor uuid,p_object uuid,p_stream uuid,p_payer uuid,p_side text,p_expected integer,p_payload jsonb)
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
 -- Database-enforced draft-only gate: a transport credential cannot record legal acceptance or withdrawal.
 if q.status is null or q.status not in ('concept','voorgesteld') or q.evidence_reference is not null
 then raise exception 'Legal status not released' using errcode='42501';end if;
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
RESET ROLE;
REVOKE CREATE ON SCHEMA bito_portal_private FROM bito_connect_exec_brokerage_writer;
REVOKE bito_connect_exec_brokerage_writer FROM current_user GRANTED BY current_user;
DO $exact$ BEGIN
 IF (SELECT prosrc FROM pg_proc WHERE oid='bito_portal_private.review_brokerage_append(uuid,uuid,uuid,uuid,text,integer,jsonb)'::regprocedure) IS DISTINCT FROM $expected$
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
 -- Database-enforced draft-only gate: a transport credential cannot record legal acceptance or withdrawal.
 if q.status is null or q.status not in ('concept','voorgesteld') or q.evidence_reference is not null
 then raise exception 'Legal status not released' using errcode='42501';end if;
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
end $expected$
 THEN RAISE EXCEPTION 'Unexpected brokerage append source';END IF;
END $exact$;

DO $roles$ BEGIN
 IF (SELECT count(*) FROM pg_roles WHERE rolname IN ('bito_portal_brokerage_read','bito_portal_brokerage_write') AND NOT rolcanlogin AND rolconnlimit=2 AND rolvaliduntil='2000-01-01 00:00:00+00'::timestamptz)<>2
 THEN RAISE EXCEPTION 'Unexpected commercial transport state';END IF;
END $roles$;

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
DO $inventory$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='bito_portal_private' AND c.relkind='r')<>50
 OR (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private' AND p.proname LIKE '%brokerage%')<>6
 OR (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN ('bito_portal_private.brokerage_streams'::regclass,'bito_portal_private.brokerage_revisions'::regclass))<>3
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND (has_schema_privilege(oid,'bito_portal_private','USAGE') OR has_schema_privilege(oid,'bito_portal_private','CREATE')))
 THEN RAISE EXCEPTION 'Installed register inventory mismatch';END IF;
END $inventory$;

COMMIT;
SELECT 'BROKERAGE_DRAFT_ONLY_CLOSED_COMMITTED' AS result;
