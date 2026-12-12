-- ROLLBACK-ONLY candidate. NOT an approved installer. CRM project vyjocdlwfxrblusfngfq only; caller must independently verify exact project.
-- Source: reviewed disposable schema ddecfda96b12fdd39011e5c0a1b304425e22fa3a; baseline inventory 3aa75cad042798f4fb96ce8723be97bda7ab5155.
-- No data writes, new login roles, grants, publication or legal confirmation. Do not split or replace rollback with commit.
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
DO $inventory$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='bito_portal_private' AND c.relkind='r')<>50
 OR (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private' AND p.proname LIKE '%brokerage%')<>6
 OR (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN ('bito_portal_private.brokerage_streams'::regclass,'bito_portal_private.brokerage_revisions'::regclass))<>3
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND (has_schema_privilege(oid,'bito_portal_private','USAGE') OR has_schema_privilege(oid,'bito_portal_private','CREATE')))
 THEN RAISE EXCEPTION 'Installed register inventory mismatch';END IF;
END $inventory$;

DO $absent$ BEGIN
 IF to_regclass('bito_portal_private.brokerage_role_drafts') IS NOT NULL
 OR to_regprocedure('bito_portal_private.review_brokerage_role_draft_read(uuid,uuid)') IS NOT NULL
 OR to_regprocedure('bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text)') IS NOT NULL
 THEN RAISE EXCEPTION 'Role draft objects already present or rollback incomplete'; END IF;
END $absent$;
DO $before$
DECLARE actual jsonb;
BEGIN
 SELECT to_jsonb(x) INTO actual FROM (
SELECT
 md5(coalesce((SELECT string_agg((to_jsonb(r)-'rolpassword'-'rolcanlogin'-'rolvaliduntil')::text,E'\n' ORDER BY rolname) FROM pg_roles r WHERE rolname='bito_portal_brokerage_write'),'')) AS writer_invariant,
 md5(coalesce((SELECT string_agg((to_jsonb(r)-'rolpassword')::text,E'\n' ORDER BY rolname) FROM pg_roles r WHERE (left(rolname::text,12)='bito_portal_' OR left(rolname::text,18)='bito_connect_exec_') AND rolname<>'bito_portal_brokerage_write'),'')) AS other_portal_roles,
 md5(coalesce((SELECT string_agg(to_jsonb(m)::text,E'\n' ORDER BY roleid,member,grantor) FROM pg_auth_members m),'')) AS memberships,
 md5(coalesce((SELECT string_agg(to_jsonb(p)::text,E'\n' ORDER BY schemaname,tablename,policyname) FROM pg_policies p),'')) AS policies,
 md5(coalesce((SELECT string_agg(to_jsonb(p)::text,E'\n' ORDER BY p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private'),'')) AS private_functions,
 md5(coalesce((SELECT string_agg(jsonb_build_array(c.oid,c.relowner,c.relacl,c.relrowsecurity,c.relforcerowsecurity)::text,E'\n' ORDER BY c.oid) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='bito_portal_private'),'')) AS private_relation_rights,
 md5(coalesce((SELECT string_agg(jsonb_build_array(n.oid,n.nspowner,n.nspacl)::text,E'\n' ORDER BY n.oid) FROM pg_namespace n WHERE n.nspname='bito_portal_private'),'')) AS private_schema_rights
 ) x;
 IF actual IS DISTINCT FROM '{"writer_invariant":"4152932898dcf5f714c6d9d53c395a62","other_portal_roles":"c46631df395466579684203fe749e88e","memberships":"795cbb8090ef1e4f2aa5f1d7def84609","policies":"71b896a55921c867d0d6c336da9beeed","private_functions":"5a4134398f153be61c3795ea0fdefb9a","private_relation_rights":"d699e8177f6871a2f06c48ce1445461a","private_schema_rights":"5729cba2812e2a5820a0574b77716102"}'::jsonb THEN RAISE EXCEPTION 'Existing security fingerprints differ (before)'; END IF;
END $before$;

-- BEGIN REVIEWED SCHEMA BODY
DO $guard$
BEGIN
 IF current_database()<>'postgres' OR session_user<>'postgres' OR current_user<>'postgres'
 OR to_regclass('bito_portal_private.brokerage_role_drafts') IS NOT NULL
 OR NOT EXISTS (
   SELECT 1 FROM pg_constraint
   WHERE conrelid='bito_portal_private.agreement_template_drafts'::regclass
   AND conname='agreement_template_drafts_kind_check' AND contype='c' AND convalidated
   AND pg_get_constraintdef(oid) = 'CHECK ((kind = ANY (ARRAY[''platform_nda''::text, ''object_nda_clause''::text, ''buyer_fee''::text, ''seller_mandate''::text, ''terms_of_use''::text, ''privacy_notice''::text, ''intermediary_agreement''::text])))'
 ) THEN RAISE EXCEPTION 'Unexpected production-compatible schema or original kind constraint'; END IF;
END $guard$;
ALTER TABLE bito_portal_private.agreement_template_drafts
 DROP CONSTRAINT agreement_template_drafts_kind_check,
 ADD CONSTRAINT agreement_template_drafts_kind_check CHECK (
  kind = ANY (ARRAY['platform_nda'::text,'object_nda_clause'::text,'buyer_fee'::text,'seller_mandate'::text,'terms_of_use'::text,'privacy_notice'::text,'intermediary_agreement'::text,'seller_engagement'::text,'seller_fee'::text])
 );
-- Store only an internal proposal for the brokerage side. Never legal approval.
-- No backfill or default inference from old fee records, no updates to objects.
CREATE TABLE bito_portal_private.brokerage_role_drafts (
 object_id uuid NOT NULL REFERENCES public.objecten(id),
 revision integer NOT NULL CHECK (revision BETWEEN 1 AND 2147483646),
 proposed_side text NOT NULL CHECK (proposed_side IN ('onbekend','koper','verkoper')),
 seller_id uuid REFERENCES public.relaties(id),
 change_reason text NOT NULL CHECK (length(trim(change_reason)) BETWEEN 1 AND 1000 AND change_reason=trim(change_reason)),
 created_by uuid NOT NULL REFERENCES auth.users(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(object_id,revision),
 CHECK ((proposed_side='onbekend')=(seller_id IS NULL))
);
ALTER TABLE bito_portal_private.brokerage_role_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.brokerage_role_drafts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON bito_portal_private.brokerage_role_drafts FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION bito_portal_private.review_brokerage_role_draft_read(p_actor uuid,p_object uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE r bito_portal_private.brokerage_role_drafts%ROWTYPE;
BEGIN
 IF p_actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin')
 OR p_object IS NULL OR NOT EXISTS(SELECT 1 FROM public.objecten WHERE id=p_object AND soft_deleted_at IS NULL)
 THEN RAISE EXCEPTION 'Role draft access denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM bito_portal_private.brokerage_role_drafts WHERE object_id=p_object ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND THEN RETURN jsonb_build_object('objectId',p_object,'revision',0,'proposedSide','onbekend','sellerId',NULL,'changeReason',NULL,'status','niet_ingesteld'); END IF;
 RETURN jsonb_build_object('objectId',p_object,'revision',r.revision,'proposedSide',r.proposed_side,'sellerId',r.seller_id,'changeReason',r.change_reason,'status','concept');
END $fn$;

CREATE FUNCTION bito_portal_private.review_brokerage_role_draft_append(p_actor uuid,p_object uuid,p_expected integer,p_side text,p_seller uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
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
END $fn$;
REVOKE ALL ON FUNCTION bito_portal_private.review_brokerage_role_draft_read(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text) FROM PUBLIC,anon,authenticated,service_role;

DO $check$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_class c CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a WHERE c.oid='bito_portal_private.brokerage_role_drafts'::regclass AND a.grantee<>c.relowner)
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid IN ('bito_portal_private.review_brokerage_role_draft_read(uuid,uuid)'::regprocedure,'bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text)'::regprocedure) AND a.grantee<>p.proowner)
 THEN RAISE EXCEPTION 'Unexpected role-draft privilege'; END IF;
END $check$;

-- END REVIEWED SCHEMA BODY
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

SELECT 'BROKERAGE_ROLE_DRAFT_CLOSED_SCHEMA_PROBE_PASS' AS result;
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
DO $inventory$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='bito_portal_private' AND c.relkind='r')<>50
 OR (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private' AND p.proname LIKE '%brokerage%')<>6
 OR (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN ('bito_portal_private.brokerage_streams'::regclass,'bito_portal_private.brokerage_revisions'::regclass))<>3
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND (has_schema_privilege(oid,'bito_portal_private','USAGE') OR has_schema_privilege(oid,'bito_portal_private','CREATE')))
 THEN RAISE EXCEPTION 'Installed register inventory mismatch';END IF;
END $inventory$;

DO $absent$ BEGIN
 IF to_regclass('bito_portal_private.brokerage_role_drafts') IS NOT NULL
 OR to_regprocedure('bito_portal_private.review_brokerage_role_draft_read(uuid,uuid)') IS NOT NULL
 OR to_regprocedure('bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text)') IS NOT NULL
 THEN RAISE EXCEPTION 'Role draft objects already present or rollback incomplete'; END IF;
END $absent$;
DO $rolled_back$
DECLARE actual jsonb;
BEGIN
 SELECT to_jsonb(x) INTO actual FROM (
SELECT
 md5(coalesce((SELECT string_agg((to_jsonb(r)-'rolpassword'-'rolcanlogin'-'rolvaliduntil')::text,E'\n' ORDER BY rolname) FROM pg_roles r WHERE rolname='bito_portal_brokerage_write'),'')) AS writer_invariant,
 md5(coalesce((SELECT string_agg((to_jsonb(r)-'rolpassword')::text,E'\n' ORDER BY rolname) FROM pg_roles r WHERE (left(rolname::text,12)='bito_portal_' OR left(rolname::text,18)='bito_connect_exec_') AND rolname<>'bito_portal_brokerage_write'),'')) AS other_portal_roles,
 md5(coalesce((SELECT string_agg(to_jsonb(m)::text,E'\n' ORDER BY roleid,member,grantor) FROM pg_auth_members m),'')) AS memberships,
 md5(coalesce((SELECT string_agg(to_jsonb(p)::text,E'\n' ORDER BY schemaname,tablename,policyname) FROM pg_policies p),'')) AS policies,
 md5(coalesce((SELECT string_agg(to_jsonb(p)::text,E'\n' ORDER BY p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private'),'')) AS private_functions,
 md5(coalesce((SELECT string_agg(jsonb_build_array(c.oid,c.relowner,c.relacl,c.relrowsecurity,c.relforcerowsecurity)::text,E'\n' ORDER BY c.oid) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='bito_portal_private'),'')) AS private_relation_rights,
 md5(coalesce((SELECT string_agg(jsonb_build_array(n.oid,n.nspowner,n.nspacl)::text,E'\n' ORDER BY n.oid) FROM pg_namespace n WHERE n.nspname='bito_portal_private'),'')) AS private_schema_rights
 ) x;
 IF actual IS DISTINCT FROM '{"writer_invariant":"4152932898dcf5f714c6d9d53c395a62","other_portal_roles":"c46631df395466579684203fe749e88e","memberships":"795cbb8090ef1e4f2aa5f1d7def84609","policies":"71b896a55921c867d0d6c336da9beeed","private_functions":"5a4134398f153be61c3795ea0fdefb9a","private_relation_rights":"d699e8177f6871a2f06c48ce1445461a","private_schema_rights":"5729cba2812e2a5820a0574b77716102"}'::jsonb THEN RAISE EXCEPTION 'Existing security fingerprints differ (rolled_back)'; END IF;
END $rolled_back$;

SELECT 'BROKERAGE_ROLE_DRAFT_ROLLBACK_VERIFIED' AS result;
COMMIT;
