-- ROLLBACK ONLY; NOT authorized for production execution.
-- CRM project vyjocdlwfxrblusfngfq only. Exact validated closed-install check 440ee7454b3cf3f4d1083ccae6f949b059fb6ec9.
-- Non-superuser transport core 2216a4350cec774fed3aa246d14c6ad913431d89; fixes 0LP01; no data DML, no login activation.
-- Existing session boolean receives temporary EXECUTE rights only for two new NOLOGIN executors.
BEGIN ISOLATION LEVEL REPEATABLE READ;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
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
 IF (SELECT count(*) FROM pg_roles WHERE rolname IN ('bito_portal_brokerage_read','bito_portal_brokerage_write') AND rolconnlimit=2 AND rolcanlogin AND rolvaliduntil>now())<>2
 THEN RAISE EXCEPTION 'Unexpected commercial transport state';END IF;
END $roles$;

DO $verify$ BEGIN
 IF (SELECT count(*) FROM bito_portal_private.settings)<>1 OR EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE enabled IS DISTINCT FROM false OR external_issuer IS NOT NULL)
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts) OR EXISTS(SELECT 1 FROM bito_portal_private.pilot_legal_evidence)
 OR (SELECT count(*) FROM pg_roles WHERE left(rolname::text,12)='bito_portal_' AND rolcanlogin)<>9
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('bito_portal_private.brokerage_streams'::regclass,'bito_portal_private.brokerage_revisions'::regclass) AND relrowsecurity AND relforcerowsecurity)<>2
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_revisions WHERE status NOT IN ('concept','voorgesteld') OR evidence_reference IS NOT NULL)
 OR (SELECT count(*) FROM pg_roles WHERE rolname IN ('bito_connect_exec_brokerage_reader','bito_connect_exec_brokerage_writer','bito_portal_brokerage_read','bito_portal_brokerage_write') AND (rolcanlogin=(rolname IN ('bito_portal_brokerage_read','bito_portal_brokerage_write'))) AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication AND NOT has_schema_privilege(oid,'bito_portal_private','CREATE'))<>4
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
DO $installed$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='bito_portal_private.agreement_template_drafts'::regclass AND conname='agreement_template_drafts_kind_check' AND contype='c' AND convalidated AND pg_get_constraintdef(oid)='CHECK ((kind = ANY (ARRAY[''platform_nda''::text, ''object_nda_clause''::text, ''buyer_fee''::text, ''seller_mandate''::text, ''terms_of_use''::text, ''privacy_notice''::text, ''intermediary_agreement''::text, ''seller_engagement''::text, ''seller_fee''::text])))')
 THEN RAISE EXCEPTION 'Installed document catalog or database identity differs'; END IF;
END $installed$;
DO $closed$ BEGIN
 IF (SELECT count(*) FROM bito_portal_private.brokerage_role_drafts)<>0
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='bito_portal_private' AND c.relkind='r')<>51
 OR (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private' AND p.proname LIKE '%brokerage%')<>8
 OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='bito_portal_private.brokerage_role_drafts'::regclass AND relrowsecurity AND relforcerowsecurity AND pg_get_userbyid(relowner)='postgres')
 OR (SELECT count(*) FROM pg_proc WHERE oid IN ('bito_portal_private.review_brokerage_role_draft_read(uuid,uuid)'::regprocedure,'bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text)'::regprocedure) AND NOT prosecdef AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=pg_catalog'])<>2
 OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='bito_portal_private' AND tablename='brokerage_role_drafts')
 OR EXISTS(SELECT 1 FROM pg_roles r WHERE (r.rolname IN ('anon','authenticated','service_role') OR left(r.rolname::text,12)='bito_portal_' OR left(r.rolname::text,18)='bito_connect_exec_') AND (
 has_table_privilege(r.oid,'bito_portal_private.brokerage_role_drafts','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 OR has_any_column_privilege(r.oid,'bito_portal_private.brokerage_role_drafts','SELECT,INSERT,UPDATE,REFERENCES')
 OR has_function_privilege(r.oid,'bito_portal_private.review_brokerage_role_draft_read(uuid,uuid)','EXECUTE')
 OR has_function_privilege(r.oid,'bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text)','EXECUTE')))
 OR (SELECT count(*) FROM bito_portal_private.settings)<>1
 OR EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE enabled IS DISTINCT FROM false OR external_issuer IS NOT NULL)
 THEN RAISE EXCEPTION 'Closed installation rehearsal verification failed'; END IF;
END $closed$;
DO $after$
DECLARE actual jsonb;
BEGIN
 SELECT to_jsonb(x) INTO actual FROM (
SELECT
 md5(coalesce((SELECT string_agg((to_jsonb(r)-'rolpassword'-'rolcanlogin'-'rolvaliduntil')::text,E'\n' ORDER BY rolname) FROM pg_roles r WHERE rolname='bito_portal_brokerage_write'),'')) AS writer_invariant,
 md5(coalesce((SELECT string_agg((to_jsonb(r)-'rolpassword')::text,E'\n' ORDER BY rolname) FROM pg_roles r WHERE (left(rolname::text,12)='bito_portal_' OR left(rolname::text,18)='bito_connect_exec_') AND rolname<>'bito_portal_brokerage_write'),'')) AS other_portal_roles,
 md5(coalesce((SELECT string_agg(to_jsonb(m)::text,E'\n' ORDER BY roleid,member,grantor) FROM pg_auth_members m),'')) AS memberships,
 md5(coalesce((SELECT string_agg(to_jsonb(p)::text,E'\n' ORDER BY schemaname,tablename,policyname) FROM pg_policies p),'')) AS policies,
 md5(coalesce((SELECT string_agg(to_jsonb(p)::text,E'\n' ORDER BY p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private' AND p.oid NOT IN ('bito_portal_private.review_brokerage_role_draft_read(uuid,uuid)'::regprocedure,'bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text)'::regprocedure)),'')) AS private_functions,
 md5(coalesce((SELECT string_agg(jsonb_build_array(c.oid,c.relowner,c.relacl,c.relrowsecurity,c.relforcerowsecurity)::text,E'\n' ORDER BY c.oid) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='bito_portal_private' AND c.oid NOT IN ('bito_portal_private.brokerage_role_drafts'::regclass,'bito_portal_private.brokerage_role_drafts_pkey'::regclass)),'')) AS private_relation_rights,
 md5(coalesce((SELECT string_agg(jsonb_build_array(n.oid,n.nspowner,n.nspacl)::text,E'\n' ORDER BY n.oid) FROM pg_namespace n WHERE n.nspname='bito_portal_private'),'')) AS private_schema_rights
 ) x;
 IF actual IS DISTINCT FROM '{"writer_invariant":"4152932898dcf5f714c6d9d53c395a62","other_portal_roles":"c46631df395466579684203fe749e88e","memberships":"795cbb8090ef1e4f2aa5f1d7def84609","policies":"71b896a55921c867d0d6c336da9beeed","private_functions":"5a4134398f153be61c3795ea0fdefb9a","private_relation_rights":"d699e8177f6871a2f06c48ce1445461a","private_schema_rights":"5729cba2812e2a5820a0574b77716102"}'::jsonb THEN RAISE EXCEPTION 'Existing security fingerprints differ (after)'; END IF;
END $after$;

DO $sourcecheck$ BEGIN
 IF (SELECT prosrc FROM pg_proc WHERE oid='bito_portal_private.review_brokerage_role_draft_read(uuid,uuid)'::regprocedure) IS DISTINCT FROM $rolebody$
DECLARE r bito_portal_private.brokerage_role_drafts%ROWTYPE;
BEGIN
 IF p_actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin')
 OR p_object IS NULL OR NOT EXISTS(SELECT 1 FROM public.objecten WHERE id=p_object AND soft_deleted_at IS NULL)
 THEN RAISE EXCEPTION 'Role draft access denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM bito_portal_private.brokerage_role_drafts WHERE object_id=p_object ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND THEN RETURN jsonb_build_object('objectId',p_object,'revision',0,'proposedSide','onbekend','sellerId',NULL,'changeReason',NULL,'status','niet_ingesteld'); END IF;
 RETURN jsonb_build_object('objectId',p_object,'revision',r.revision,'proposedSide',r.proposed_side,'sellerId',r.seller_id,'changeReason',r.change_reason,'status','concept');
END $rolebody$
 OR (SELECT prosrc FROM pg_proc WHERE oid='bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text)'::regprocedure) IS DISTINCT FROM $rolebody$
DECLARE actual integer; o public.objecten%ROWTYPE;
BEGIN
 IF p_actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin')
 OR p_object IS NULL THEN RAISE EXCEPTION 'Role draft access denied' USING ERRCODE='42501'; END IF;
 IF p_expected IS NULL OR p_expected NOT BETWEEN 0 AND 2147483645
 OR p_side IS NULL OR p_side NOT IN ('onbekend','koper','verkoper')
 OR ((p_side='onbekend') IS DISTINCT FROM (p_seller IS NULL))
 OR p_reason IS NULL OR p_reason<>trim(p_reason) OR length(p_reason) NOT BETWEEN 1 AND 1000
 THEN RAISE EXCEPTION 'Invalid role draft' USING ERRCODE='22023'; END IF;
 -- Serializes revision creation; recheck current object relationship under row lock.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_object::text,78220));
 SELECT * INTO o FROM public.objecten WHERE id=p_object AND soft_deleted_at IS NULL AND NOT is_archived FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Role draft access denied' USING ERRCODE='42501'; END IF;
 IF p_seller IS NOT NULL AND (
   (p_seller IS DISTINCT FROM o.verkoper_relatie_id AND p_seller IS DISTINCT FROM o.eigenaar_relatie_id)
   OR NOT EXISTS(SELECT 1 FROM public.relaties WHERE id=p_seller AND soft_deleted_at IS NULL)
 ) THEN RAISE EXCEPTION 'Seller relationship not current' USING ERRCODE='42501'; END IF;
 SELECT coalesce(max(revision),0) INTO actual FROM bito_portal_private.brokerage_role_drafts WHERE object_id=p_object;
 IF actual<>p_expected THEN RAISE EXCEPTION 'Role draft revision conflict' USING ERRCODE='40001'; END IF;
 INSERT INTO bito_portal_private.brokerage_role_drafts(object_id,revision,proposed_side,seller_id,change_reason,created_by)
 VALUES(p_object,actual+1,p_side,p_seller,p_reason,p_actor);
 RETURN bito_portal_private.review_brokerage_role_draft_read(p_actor,p_object);
END $rolebody$
 THEN RAISE EXCEPTION 'Installed role draft function source differs'; END IF;
END $sourcecheck$;
DO $session_pre$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR current_setting('createrole_self_grant')<>''
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR NOT rolcreaterole OR NOT rolbypassrls))
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname LIKE 'bito_role_session_%')
 OR EXISTS(SELECT 1 FROM pg_policies WHERE policyname LIKE 'role_transport_session_%')
 OR to_regprocedure('bito_portal_private.role_transport_session_read(uuid,uuid,uuid)') IS NOT NULL
 OR to_regprocedure('bito_portal_private.role_transport_session_append(uuid,uuid,uuid,integer,text,uuid,text)') IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='bito_portal_private.runtime_internal_session_exists(uuid,uuid)'::regprocedure AND pg_get_userbyid(proowner)='postgres' AND prosecdef AND md5(prosrc)='5187814f83335530073193345ba3454f' AND proacl::text='{postgres=X/postgres,bito_portal_account_admin=X/postgres,bito_portal_v2_account=X/postgres}' AND proconfig=ARRAY['search_path=""'])
 THEN RAISE EXCEPTION 'Session transport baseline mismatch'; END IF;
END $session_pre$;

-- BEGIN COMPATIBLE SESSION CORE
DO $guard$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>current_user OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR NOT rolcreaterole OR NOT rolbypassrls))
 OR to_regclass('bito_portal_private.brokerage_role_drafts') IS NULL
 OR to_regprocedure('bito_portal_private.runtime_internal_session_exists(uuid,uuid)') IS NULL
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('bito_role_session_read_exec','bito_role_session_write_exec','bito_role_session_read','bito_role_session_write'))
 THEN RAISE EXCEPTION 'Production rollback-only non-superuser session transport rehearsal required'; END IF;
END $guard$;
CREATE ROLE bito_role_session_read_exec NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
CREATE ROLE bito_role_session_write_exec NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
CREATE ROLE bito_role_session_read NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION CONNECTION LIMIT 2 VALID UNTIL '2000-01-01 00:00:00+00';
CREATE ROLE bito_role_session_write NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION CONNECTION LIMIT 2 VALID UNTIL '2000-01-01 00:00:00+00';
-- PostgreSQL 17 automatically grants ADMIN to a non-superuser role creator.
-- Add a separate self-granted SET-only membership, then revoke only that grant.
-- ACLs are configured before transferring function ownership.
GRANT bito_role_session_read_exec,bito_role_session_write_exec TO CURRENT_USER WITH ADMIN FALSE, INHERIT FALSE, SET TRUE;
GRANT CREATE ON SCHEMA bito_portal_private TO bito_role_session_read_exec,bito_role_session_write_exec;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_internal_session_exists(uuid,uuid) TO bito_role_session_read_exec,bito_role_session_write_exec;
GRANT USAGE ON SCHEMA public,bito_portal_private TO bito_role_session_read_exec,bito_role_session_write_exec;
GRANT USAGE ON SCHEMA bito_portal_private TO bito_role_session_read,bito_role_session_write;
GRANT SELECT(id,soft_deleted_at,is_archived,verkoper_relatie_id,eigenaar_relatie_id) ON public.objecten TO bito_role_session_read_exec,bito_role_session_write_exec;
GRANT SELECT(user_id,role) ON public.user_roles TO bito_role_session_read_exec,bito_role_session_write_exec;
GRANT SELECT(id,soft_deleted_at) ON public.relaties TO bito_role_session_read_exec,bito_role_session_write_exec;
GRANT SELECT(object_id,revision,proposed_side,seller_id,change_reason) ON bito_portal_private.brokerage_role_drafts TO bito_role_session_read_exec,bito_role_session_write_exec;
GRANT INSERT(object_id,revision,proposed_side,seller_id,change_reason,created_by) ON bito_portal_private.brokerage_role_drafts TO bito_role_session_write_exec;
CREATE POLICY role_transport_session_objects ON public.objecten FOR SELECT TO bito_role_session_read_exec,bito_role_session_write_exec USING (soft_deleted_at IS NULL);
CREATE POLICY role_transport_session_users ON public.user_roles FOR SELECT TO bito_role_session_read_exec,bito_role_session_write_exec USING (role::text='admin');
CREATE POLICY role_transport_session_relations ON public.relaties FOR SELECT TO bito_role_session_read_exec,bito_role_session_write_exec USING (soft_deleted_at IS NULL);
CREATE POLICY role_transport_session_read ON bito_portal_private.brokerage_role_drafts FOR SELECT TO bito_role_session_read_exec,bito_role_session_write_exec USING (true);
CREATE POLICY role_transport_session_append ON bito_portal_private.brokerage_role_drafts FOR INSERT TO bito_role_session_write_exec WITH CHECK (true);

-- Server supplies verified actor AND session from signature-verified JWT and origin checks.
-- Database rechecks actor/session association and expiry; credentials remain trusted server-only.
-- Separate restricted definer owners only. Neither owner is postgres nor bypasses RLS.
CREATE FUNCTION bito_portal_private.role_transport_session_read(p_actor uuid,p_session uuid,p_object uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE r record;
BEGIN
 IF p_actor IS NULL OR p_session IS NULL OR bito_portal_private.runtime_internal_session_exists(p_actor,p_session) IS DISTINCT FROM true OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin')
 OR p_object IS NULL OR NOT EXISTS(SELECT 1 FROM public.objecten WHERE id=p_object AND soft_deleted_at IS NULL)
 THEN RAISE EXCEPTION 'Role draft access denied' USING ERRCODE='42501'; END IF;
 SELECT revision,proposed_side,seller_id,change_reason INTO r FROM bito_portal_private.brokerage_role_drafts WHERE object_id=p_object ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND THEN RETURN jsonb_build_object('objectId',p_object,'revision',0,'proposedSide','onbekend','sellerId',NULL,'changeReason',NULL,'status','niet_ingesteld'); END IF;
 RETURN jsonb_build_object('objectId',p_object,'revision',r.revision,'proposedSide',r.proposed_side,'sellerId',r.seller_id,'changeReason',r.change_reason,'status','concept');
END $fn$;
REVOKE ALL ON FUNCTION bito_portal_private.role_transport_session_read(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION bito_portal_private.role_transport_session_read(uuid,uuid,uuid) TO bito_role_session_read;
ALTER FUNCTION bito_portal_private.role_transport_session_read(uuid,uuid,uuid) OWNER TO bito_role_session_read_exec;

CREATE FUNCTION bito_portal_private.role_transport_session_append(p_actor uuid,p_session uuid,p_object uuid,p_expected integer,p_side text,p_seller uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE actual integer;
BEGIN
 IF p_actor IS NULL OR p_session IS NULL OR bito_portal_private.runtime_internal_session_exists(p_actor,p_session) IS DISTINCT FROM true OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin') OR p_object IS NULL
 THEN RAISE EXCEPTION 'Role draft access denied' USING ERRCODE='42501'; END IF;
 IF p_expected IS NULL OR p_expected NOT BETWEEN 0 AND 2147483645 OR p_side IS NULL OR p_side NOT IN ('onbekend','koper','verkoper')
 OR ((p_side='onbekend') IS DISTINCT FROM (p_seller IS NULL)) OR p_reason IS NULL OR p_reason<>trim(p_reason) OR length(p_reason) NOT BETWEEN 1 AND 1000
 THEN RAISE EXCEPTION 'Invalid role draft' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_object::text,78220));
 IF bito_portal_private.runtime_internal_session_exists(p_actor,p_session) IS DISTINCT FROM true OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin') THEN RAISE EXCEPTION 'Role draft session no longer active' USING ERRCODE='42501'; END IF;
 -- No FOR UPDATE on CRM tables: no grant of CRM write privileges.
 -- This is a proposal, not current legal authority. Source facts must be
 -- independently revalidated before confirmation, publication and bids.
 IF NOT EXISTS(SELECT 1 FROM public.objecten WHERE id=p_object AND soft_deleted_at IS NULL AND NOT is_archived AND (p_seller IS NULL OR p_seller IN (verkoper_relatie_id,eigenaar_relatie_id)))
 OR (p_seller IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.relaties WHERE id=p_seller AND soft_deleted_at IS NULL))
 THEN RAISE EXCEPTION 'Seller relationship not current' USING ERRCODE='42501'; END IF;
 SELECT coalesce(max(revision),0) INTO actual FROM bito_portal_private.brokerage_role_drafts WHERE object_id=p_object;
 IF actual<>p_expected THEN RAISE EXCEPTION 'Role draft revision conflict' USING ERRCODE='40001'; END IF;
 INSERT INTO bito_portal_private.brokerage_role_drafts(object_id,revision,proposed_side,seller_id,change_reason,created_by)
 VALUES(p_object,actual+1,p_side,p_seller,p_reason,p_actor);
 RETURN jsonb_build_object('objectId',p_object,'revision',actual+1,'proposedSide',p_side,'sellerId',p_seller,'changeReason',p_reason,'status','concept');
END $fn$;
REVOKE ALL ON FUNCTION bito_portal_private.role_transport_session_append(uuid,uuid,uuid,integer,text,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION bito_portal_private.role_transport_session_append(uuid,uuid,uuid,integer,text,uuid,text) TO bito_role_session_write;
ALTER FUNCTION bito_portal_private.role_transport_session_append(uuid,uuid,uuid,integer,text,uuid,text) OWNER TO bito_role_session_write_exec;

-- End ownership transfer. No executor may create schema objects or be used by
-- SET ROLE through the administrative membership. No login is enabled.
REVOKE CREATE ON SCHEMA bito_portal_private FROM bito_role_session_read_exec,bito_role_session_write_exec;
REVOKE bito_role_session_read_exec,bito_role_session_write_exec FROM CURRENT_USER GRANTED BY CURRENT_USER;
DO $closed_transport$
BEGIN
 IF (SELECT count(*) FROM pg_roles WHERE rolname IN ('bito_role_session_read_exec','bito_role_session_write_exec','bito_role_session_read','bito_role_session_write') AND NOT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication AND NOT has_schema_privilege(oid,'bito_portal_private','CREATE'))<>4
 OR (SELECT count(*) FROM pg_roles WHERE rolname IN ('bito_role_session_read','bito_role_session_write') AND rolconnlimit=2 AND rolvaliduntil='2000-01-01 00:00:00+00'::timestamptz)<>2
 OR EXISTS(SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.roleid WHERE r.rolname IN ('bito_role_session_read_exec','bito_role_session_write_exec','bito_role_session_read','bito_role_session_write') AND (pg_get_userbyid(m.member)<>current_user OR NOT m.admin_option OR m.set_option OR m.inherit_option))
 OR EXISTS(SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname IN ('bito_role_session_read_exec','bito_role_session_write_exec','bito_role_session_read','bito_role_session_write'))
 THEN RAISE EXCEPTION 'Unsafe session transport role attributes or membership'; END IF;
 IF (SELECT count(*) FROM pg_proc WHERE oid IN ('bito_portal_private.role_transport_session_read(uuid,uuid,uuid)'::regprocedure,'bito_portal_private.role_transport_session_append(uuid,uuid,uuid,integer,text,uuid,text)'::regprocedure) AND prosecdef AND proconfig=ARRAY['search_path=pg_catalog'] AND pg_get_userbyid(proowner)=CASE WHEN proname='role_transport_session_read' THEN 'bito_role_session_read_exec' ELSE 'bito_role_session_write_exec' END)<>2
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid IN ('bito_portal_private.role_transport_session_read(uuid,uuid,uuid)'::regprocedure,'bito_portal_private.role_transport_session_append(uuid,uuid,uuid,integer,text,uuid,text)'::regprocedure) AND a.grantee<>p.proowner AND (a.grantee<>(SELECT oid FROM pg_roles WHERE rolname=CASE WHEN p.proname='role_transport_session_read' THEN 'bito_role_session_read' ELSE 'bito_role_session_write' END) OR a.privilege_type<>'EXECUTE' OR a.is_grantable))
 OR EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname IN ('bito_role_session_read','bito_role_session_write') AND has_function_privilege(r.oid,'bito_portal_private.runtime_internal_session_exists(uuid,uuid)','EXECUTE'))
 THEN RAISE EXCEPTION 'Unsafe session transport facade permissions'; END IF;
END $closed_transport$;

-- END COMPATIBLE SESSION CORE
DO $acl$
DECLARE role_name text; tbl text;
BEGIN
 FOREACH role_name IN ARRAY ARRAY['bito_role_session_read_exec','bito_role_session_write_exec','bito_role_session_read','bito_role_session_write'] LOOP
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=role_name AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolinherit OR rolcreaterole OR rolcreatedb OR rolreplication))
  THEN RAISE EXCEPTION 'Unsafe role'; END IF;
  FOREACH tbl IN ARRAY ARRAY['public.objecten','public.relaties','public.user_roles'] LOOP
   IF has_table_privilege(role_name,tbl,'INSERT,UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege(role_name,tbl,'INSERT,UPDATE,REFERENCES') THEN RAISE EXCEPTION 'CRM write privilege'; END IF;
  END LOOP;
  IF has_table_privilege(role_name,'bito_portal_private.brokerage_role_drafts','UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege(role_name,'bito_portal_private.brokerage_role_drafts','UPDATE') THEN RAISE EXCEPTION 'History mutation privilege'; END IF;
 END LOOP;
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role','bito_portal_brokerage_read','bito_portal_brokerage_write','bito_role_session_read','bito_role_session_write'] LOOP
  IF has_any_column_privilege(role_name,'bito_portal_private.brokerage_role_drafts','SELECT,INSERT,UPDATE,REFERENCES') OR has_table_privilege(role_name,'bito_portal_private.brokerage_role_drafts','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
  THEN RAISE EXCEPTION 'Direct register access'; END IF;
  IF has_function_privilege(role_name,'bito_portal_private.role_transport_session_read(uuid,uuid,uuid)','EXECUTE') IS DISTINCT FROM (role_name='bito_role_session_read')
  OR has_function_privilege(role_name,'bito_portal_private.role_transport_session_append(uuid,uuid,uuid,integer,text,uuid,text)','EXECUTE') IS DISTINCT FROM (role_name='bito_role_session_write')
  THEN RAISE EXCEPTION 'Unexpected transport execute grant'; END IF;
 END LOOP;
END $acl$;
DO $session_after$ BEGIN
 IF (SELECT count(*) FROM bito_portal_private.brokerage_role_drafts)<>0 OR EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE enabled IS DISTINCT FROM false OR external_issuer IS NOT NULL)
 OR (SELECT count(*) FROM pg_policies WHERE policyname LIKE 'role_transport_session_%')<>5
 OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='bito_portal_private.runtime_internal_session_exists(uuid,uuid)'::regprocedure AND pg_get_userbyid(proowner)='postgres' AND prosecdef AND md5(prosrc)='5187814f83335530073193345ba3454f' AND proconfig=ARRAY['search_path=""'])
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a WHERE p.oid='bito_portal_private.runtime_internal_session_exists(uuid,uuid)'::regprocedure AND (a.grantee=0 OR pg_get_userbyid(a.grantee) NOT IN ('postgres','bito_portal_account_admin','bito_portal_v2_account','bito_role_session_read_exec','bito_role_session_write_exec') OR a.privilege_type<>'EXECUTE' OR a.is_grantable))
 OR (SELECT count(*) FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a WHERE p.oid='bito_portal_private.runtime_internal_session_exists(uuid,uuid)'::regprocedure AND a.privilege_type='EXECUTE')<>5
 OR EXISTS(SELECT 1 FROM pg_roles r CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE r.rolname IN ('bito_role_session_read','bito_role_session_write') AND n.nspname IN ('public','bito_portal_private','auth') AND c.relkind IN ('r','p','v','m','f') AND (has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
 OR EXISTS(SELECT 1 FROM pg_roles r CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE r.rolname IN ('bito_role_session_read_exec','bito_role_session_write_exec') AND n.nspname IN ('public','auth') AND c.relkind IN ('r','p','v','m','f') AND (has_table_privilege(r.oid,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(r.oid,c.oid,'INSERT,UPDATE,REFERENCES')))
 THEN RAISE EXCEPTION 'Session transport closed privilege checks failed'; END IF;
END $session_after$;

SELECT 'ROLE_SESSION_NONSUPER_REHEARSAL_PASS' AS result;
ROLLBACK;

BEGIN READ ONLY;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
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
 IF (SELECT count(*) FROM pg_roles WHERE rolname IN ('bito_portal_brokerage_read','bito_portal_brokerage_write') AND rolconnlimit=2 AND rolcanlogin AND rolvaliduntil>now())<>2
 THEN RAISE EXCEPTION 'Unexpected commercial transport state';END IF;
END $roles$;

DO $verify$ BEGIN
 IF (SELECT count(*) FROM bito_portal_private.settings)<>1 OR EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE enabled IS DISTINCT FROM false OR external_issuer IS NOT NULL)
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts) OR EXISTS(SELECT 1 FROM bito_portal_private.pilot_legal_evidence)
 OR (SELECT count(*) FROM pg_roles WHERE left(rolname::text,12)='bito_portal_' AND rolcanlogin)<>9
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('bito_portal_private.brokerage_streams'::regclass,'bito_portal_private.brokerage_revisions'::regclass) AND relrowsecurity AND relforcerowsecurity)<>2
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_revisions WHERE status NOT IN ('concept','voorgesteld') OR evidence_reference IS NOT NULL)
 OR (SELECT count(*) FROM pg_roles WHERE rolname IN ('bito_connect_exec_brokerage_reader','bito_connect_exec_brokerage_writer','bito_portal_brokerage_read','bito_portal_brokerage_write') AND (rolcanlogin=(rolname IN ('bito_portal_brokerage_read','bito_portal_brokerage_write'))) AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication AND NOT has_schema_privilege(oid,'bito_portal_private','CREATE'))<>4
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
DO $installed$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='bito_portal_private.agreement_template_drafts'::regclass AND conname='agreement_template_drafts_kind_check' AND contype='c' AND convalidated AND pg_get_constraintdef(oid)='CHECK ((kind = ANY (ARRAY[''platform_nda''::text, ''object_nda_clause''::text, ''buyer_fee''::text, ''seller_mandate''::text, ''terms_of_use''::text, ''privacy_notice''::text, ''intermediary_agreement''::text, ''seller_engagement''::text, ''seller_fee''::text])))')
 THEN RAISE EXCEPTION 'Installed document catalog or database identity differs'; END IF;
END $installed$;
DO $closed$ BEGIN
 IF (SELECT count(*) FROM bito_portal_private.brokerage_role_drafts)<>0
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='bito_portal_private' AND c.relkind='r')<>51
 OR (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private' AND p.proname LIKE '%brokerage%')<>8
 OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='bito_portal_private.brokerage_role_drafts'::regclass AND relrowsecurity AND relforcerowsecurity AND pg_get_userbyid(relowner)='postgres')
 OR (SELECT count(*) FROM pg_proc WHERE oid IN ('bito_portal_private.review_brokerage_role_draft_read(uuid,uuid)'::regprocedure,'bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text)'::regprocedure) AND NOT prosecdef AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=pg_catalog'])<>2
 OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='bito_portal_private' AND tablename='brokerage_role_drafts')
 OR EXISTS(SELECT 1 FROM pg_roles r WHERE (r.rolname IN ('anon','authenticated','service_role') OR left(r.rolname::text,12)='bito_portal_' OR left(r.rolname::text,18)='bito_connect_exec_') AND (
 has_table_privilege(r.oid,'bito_portal_private.brokerage_role_drafts','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 OR has_any_column_privilege(r.oid,'bito_portal_private.brokerage_role_drafts','SELECT,INSERT,UPDATE,REFERENCES')
 OR has_function_privilege(r.oid,'bito_portal_private.review_brokerage_role_draft_read(uuid,uuid)','EXECUTE')
 OR has_function_privilege(r.oid,'bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text)','EXECUTE')))
 OR (SELECT count(*) FROM bito_portal_private.settings)<>1
 OR EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE enabled IS DISTINCT FROM false OR external_issuer IS NOT NULL)
 THEN RAISE EXCEPTION 'Closed installation rehearsal verification failed'; END IF;
END $closed$;
DO $after$
DECLARE actual jsonb;
BEGIN
 SELECT to_jsonb(x) INTO actual FROM (
SELECT
 md5(coalesce((SELECT string_agg((to_jsonb(r)-'rolpassword'-'rolcanlogin'-'rolvaliduntil')::text,E'\n' ORDER BY rolname) FROM pg_roles r WHERE rolname='bito_portal_brokerage_write'),'')) AS writer_invariant,
 md5(coalesce((SELECT string_agg((to_jsonb(r)-'rolpassword')::text,E'\n' ORDER BY rolname) FROM pg_roles r WHERE (left(rolname::text,12)='bito_portal_' OR left(rolname::text,18)='bito_connect_exec_') AND rolname<>'bito_portal_brokerage_write'),'')) AS other_portal_roles,
 md5(coalesce((SELECT string_agg(to_jsonb(m)::text,E'\n' ORDER BY roleid,member,grantor) FROM pg_auth_members m),'')) AS memberships,
 md5(coalesce((SELECT string_agg(to_jsonb(p)::text,E'\n' ORDER BY schemaname,tablename,policyname) FROM pg_policies p),'')) AS policies,
 md5(coalesce((SELECT string_agg(to_jsonb(p)::text,E'\n' ORDER BY p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private' AND p.oid NOT IN ('bito_portal_private.review_brokerage_role_draft_read(uuid,uuid)'::regprocedure,'bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text)'::regprocedure)),'')) AS private_functions,
 md5(coalesce((SELECT string_agg(jsonb_build_array(c.oid,c.relowner,c.relacl,c.relrowsecurity,c.relforcerowsecurity)::text,E'\n' ORDER BY c.oid) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='bito_portal_private' AND c.oid NOT IN ('bito_portal_private.brokerage_role_drafts'::regclass,'bito_portal_private.brokerage_role_drafts_pkey'::regclass)),'')) AS private_relation_rights,
 md5(coalesce((SELECT string_agg(jsonb_build_array(n.oid,n.nspowner,n.nspacl)::text,E'\n' ORDER BY n.oid) FROM pg_namespace n WHERE n.nspname='bito_portal_private'),'')) AS private_schema_rights
 ) x;
 IF actual IS DISTINCT FROM '{"writer_invariant":"4152932898dcf5f714c6d9d53c395a62","other_portal_roles":"c46631df395466579684203fe749e88e","memberships":"795cbb8090ef1e4f2aa5f1d7def84609","policies":"71b896a55921c867d0d6c336da9beeed","private_functions":"5a4134398f153be61c3795ea0fdefb9a","private_relation_rights":"d699e8177f6871a2f06c48ce1445461a","private_schema_rights":"5729cba2812e2a5820a0574b77716102"}'::jsonb THEN RAISE EXCEPTION 'Existing security fingerprints differ (after)'; END IF;
END $after$;

DO $sourcecheck$ BEGIN
 IF (SELECT prosrc FROM pg_proc WHERE oid='bito_portal_private.review_brokerage_role_draft_read(uuid,uuid)'::regprocedure) IS DISTINCT FROM $rolebody$
DECLARE r bito_portal_private.brokerage_role_drafts%ROWTYPE;
BEGIN
 IF p_actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin')
 OR p_object IS NULL OR NOT EXISTS(SELECT 1 FROM public.objecten WHERE id=p_object AND soft_deleted_at IS NULL)
 THEN RAISE EXCEPTION 'Role draft access denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM bito_portal_private.brokerage_role_drafts WHERE object_id=p_object ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND THEN RETURN jsonb_build_object('objectId',p_object,'revision',0,'proposedSide','onbekend','sellerId',NULL,'changeReason',NULL,'status','niet_ingesteld'); END IF;
 RETURN jsonb_build_object('objectId',p_object,'revision',r.revision,'proposedSide',r.proposed_side,'sellerId',r.seller_id,'changeReason',r.change_reason,'status','concept');
END $rolebody$
 OR (SELECT prosrc FROM pg_proc WHERE oid='bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text)'::regprocedure) IS DISTINCT FROM $rolebody$
DECLARE actual integer; o public.objecten%ROWTYPE;
BEGIN
 IF p_actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin')
 OR p_object IS NULL THEN RAISE EXCEPTION 'Role draft access denied' USING ERRCODE='42501'; END IF;
 IF p_expected IS NULL OR p_expected NOT BETWEEN 0 AND 2147483645
 OR p_side IS NULL OR p_side NOT IN ('onbekend','koper','verkoper')
 OR ((p_side='onbekend') IS DISTINCT FROM (p_seller IS NULL))
 OR p_reason IS NULL OR p_reason<>trim(p_reason) OR length(p_reason) NOT BETWEEN 1 AND 1000
 THEN RAISE EXCEPTION 'Invalid role draft' USING ERRCODE='22023'; END IF;
 -- Serializes revision creation; recheck current object relationship under row lock.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_object::text,78220));
 SELECT * INTO o FROM public.objecten WHERE id=p_object AND soft_deleted_at IS NULL AND NOT is_archived FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Role draft access denied' USING ERRCODE='42501'; END IF;
 IF p_seller IS NOT NULL AND (
   (p_seller IS DISTINCT FROM o.verkoper_relatie_id AND p_seller IS DISTINCT FROM o.eigenaar_relatie_id)
   OR NOT EXISTS(SELECT 1 FROM public.relaties WHERE id=p_seller AND soft_deleted_at IS NULL)
 ) THEN RAISE EXCEPTION 'Seller relationship not current' USING ERRCODE='42501'; END IF;
 SELECT coalesce(max(revision),0) INTO actual FROM bito_portal_private.brokerage_role_drafts WHERE object_id=p_object;
 IF actual<>p_expected THEN RAISE EXCEPTION 'Role draft revision conflict' USING ERRCODE='40001'; END IF;
 INSERT INTO bito_portal_private.brokerage_role_drafts(object_id,revision,proposed_side,seller_id,change_reason,created_by)
 VALUES(p_object,actual+1,p_side,p_seller,p_reason,p_actor);
 RETURN bito_portal_private.review_brokerage_role_draft_read(p_actor,p_object);
END $rolebody$
 THEN RAISE EXCEPTION 'Installed role draft function source differs'; END IF;
END $sourcecheck$;
DO $session_pre$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR current_setting('createrole_self_grant')<>''
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR NOT rolcreaterole OR NOT rolbypassrls))
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname LIKE 'bito_role_session_%')
 OR EXISTS(SELECT 1 FROM pg_policies WHERE policyname LIKE 'role_transport_session_%')
 OR to_regprocedure('bito_portal_private.role_transport_session_read(uuid,uuid,uuid)') IS NOT NULL
 OR to_regprocedure('bito_portal_private.role_transport_session_append(uuid,uuid,uuid,integer,text,uuid,text)') IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='bito_portal_private.runtime_internal_session_exists(uuid,uuid)'::regprocedure AND pg_get_userbyid(proowner)='postgres' AND prosecdef AND md5(prosrc)='5187814f83335530073193345ba3454f' AND proacl::text='{postgres=X/postgres,bito_portal_account_admin=X/postgres,bito_portal_v2_account=X/postgres}' AND proconfig=ARRAY['search_path=""'])
 THEN RAISE EXCEPTION 'Session transport baseline mismatch'; END IF;
END $session_pre$;

SELECT 'ROLE_SESSION_NONSUPER_ROLLBACK_VERIFIED' AS result;
COMMIT;
