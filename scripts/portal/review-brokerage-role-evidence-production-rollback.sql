-- ROLLBACK ONLY; NOT authorized for production execution.
-- CRM project vyjocdlwfxrblusfngfq only. Exact disposable core e2cce68d784de698554e0f7892cd2baf220403c1; prior session check 5ca7573f3c0e60310c57680cbb851161ecdf4e7e.
-- DDL only. No evidence data, legal confirmation, login, or external access.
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
DO $installed$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='bito_portal_private.agreement_template_drafts'::regclass AND conname='agreement_template_drafts_kind_check' AND contype='c' AND convalidated AND pg_get_constraintdef(oid)='CHECK ((kind = ANY (ARRAY[''platform_nda''::text, ''object_nda_clause''::text, ''buyer_fee''::text, ''seller_mandate''::text, ''terms_of_use''::text, ''privacy_notice''::text, ''intermediary_agreement''::text, ''seller_engagement''::text, ''seller_fee''::text])))')
 THEN RAISE EXCEPTION 'Installed document catalog or database identity differs'; END IF;
END $installed$;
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
DO $transport_sources$ BEGIN
 IF (SELECT prosrc FROM pg_proc WHERE oid='bito_portal_private.role_transport_session_read(uuid,uuid,uuid)'::regprocedure) IS DISTINCT FROM $rolebody$
DECLARE r record;
BEGIN
 IF p_actor IS NULL OR p_session IS NULL OR bito_portal_private.runtime_internal_session_exists(p_actor,p_session) IS DISTINCT FROM true OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin')
 OR p_object IS NULL OR NOT EXISTS(SELECT 1 FROM public.objecten WHERE id=p_object AND soft_deleted_at IS NULL)
 THEN RAISE EXCEPTION 'Role draft access denied' USING ERRCODE='42501'; END IF;
 SELECT revision,proposed_side,seller_id,change_reason INTO r FROM bito_portal_private.brokerage_role_drafts WHERE object_id=p_object ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND THEN RETURN jsonb_build_object('objectId',p_object,'revision',0,'proposedSide','onbekend','sellerId',NULL,'changeReason',NULL,'status','niet_ingesteld'); END IF;
 RETURN jsonb_build_object('objectId',p_object,'revision',r.revision,'proposedSide',r.proposed_side,'sellerId',r.seller_id,'changeReason',r.change_reason,'status','concept');
END $rolebody$
 OR (SELECT prosrc FROM pg_proc WHERE oid='bito_portal_private.role_transport_session_append(uuid,uuid,uuid,integer,text,uuid,text)'::regprocedure) IS DISTINCT FROM $rolebody$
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
END $rolebody$
 THEN RAISE EXCEPTION 'Installed session transport function source differs'; END IF;
END $transport_sources$;
DO $installed_closed$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR (SELECT count(*) FROM pg_roles WHERE rolname LIKE 'bito_role_session_%')<>4
 OR EXISTS(SELECT 1 FROM pg_stat_activity WHERE usename LIKE 'bito_role_session_%')
 OR (SELECT count(*) FROM pg_roles WHERE left(rolname::text,12)='bito_portal_' AND rolcanlogin)<>9
 OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='bito_portal_private.brokerage_role_drafts'::regclass AND relrowsecurity AND relforcerowsecurity AND pg_get_userbyid(relowner)='postgres')
 OR (SELECT count(*) FROM pg_proc WHERE oid IN ('bito_portal_private.review_brokerage_role_draft_read(uuid,uuid)'::regprocedure,'bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text)'::regprocedure) AND NOT prosecdef AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=pg_catalog'])<>2
 OR EXISTS(SELECT 1 FROM pg_roles r WHERE (r.rolname IN ('anon','authenticated','service_role') OR left(r.rolname::text,12)='bito_portal_' OR left(r.rolname::text,18)='bito_connect_exec_' OR r.rolname LIKE 'bito_role_session_%') AND (
 has_function_privilege(r.oid,'bito_portal_private.review_brokerage_role_draft_read(uuid,uuid)','EXECUTE') OR has_function_privilege(r.oid,'bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text)','EXECUTE')))
 THEN RAISE EXCEPTION 'Closed installation identity, owner or login guard failed'; END IF;
END $installed_closed$;
DO $evidence_pre$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>current_user
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR NOT rolcreaterole OR NOT rolbypassrls))
 OR (SELECT count(*) FROM pg_class WHERE relnamespace='bito_portal_private'::regnamespace AND relkind='r')<>51
 OR (SELECT count(*) FROM pg_class WHERE relnamespace='bito_portal_private'::regnamespace AND relkind='i')<>95
 OR EXISTS(SELECT 1 FROM pg_class WHERE relnamespace='bito_portal_private'::regnamespace AND relname IN ('brokerage_role_evidence','brokerage_role_evidence_reviews','brokerage_role_evidence_withdrawals','brokerage_role_conflict_reviews'))
 OR to_regprocedure('bito_portal_private.review_role_evidence_guard()') IS NOT NULL
 OR EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE enabled IS DISTINCT FROM false OR external_issuer IS NOT NULL)
 THEN RAISE EXCEPTION 'Evidence schema precondition failed'; END IF;
END $evidence_pre$;

-- BEGIN EVIDENCE CORE
DO $guard$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>current_user
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR NOT rolcreaterole OR NOT rolbypassrls))
 OR to_regclass('bito_portal_private.brokerage_role_drafts') IS NULL
 OR to_regclass('bito_portal_private.agreement_document_releases') IS NULL
 OR to_regclass('bito_portal_private.agreement_template_versions') IS NULL
 OR EXISTS(SELECT 1 FROM pg_class WHERE relnamespace='bito_portal_private'::regnamespace AND relname IN ('brokerage_role_evidence','brokerage_role_evidence_reviews','brokerage_role_evidence_withdrawals','brokerage_role_conflict_reviews'))
 THEN RAISE EXCEPTION 'Production rollback-only evidence schema required'; END IF;
END $guard$;

CREATE TABLE bito_portal_private.brokerage_role_evidence (
 id uuid PRIMARY KEY,
 object_id uuid NOT NULL,
 role_revision integer NOT NULL,
 party_id uuid NOT NULL REFERENCES public.relaties(id),
 kind text NOT NULL CHECK(kind IN ('seller_choice','publication_permission','seller_engagement','seller_fee','buyer_engagement','buyer_fee')),
 release_id uuid NOT NULL REFERENCES bito_portal_private.agreement_document_releases(id),
 snapshot_id uuid NOT NULL REFERENCES bito_portal_private.agreement_template_versions(id),
 body_hash text NOT NULL CHECK(body_hash ~ '^[0-9a-f]{64}$'),
 artifact_id uuid NOT NULL,
 artifact_hash text NOT NULL CHECK(artifact_hash ~ '^[0-9a-f]{64}$'),
 agreed_at timestamptz NOT NULL,
 expires_at timestamptz,
 registered_by uuid NOT NULL REFERENCES auth.users(id),
 registered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(object_id,role_revision) REFERENCES bito_portal_private.brokerage_role_drafts(object_id,revision),
 CHECK(expires_at IS NULL OR expires_at>agreed_at),
 CHECK(agreed_at<=registered_at)
);
CREATE INDEX brokerage_role_evidence_scope_idx ON bito_portal_private.brokerage_role_evidence(object_id,role_revision,party_id,kind);

CREATE TABLE bito_portal_private.brokerage_role_evidence_reviews (
 evidence_id uuid PRIMARY KEY REFERENCES bito_portal_private.brokerage_role_evidence(id),
 decision text NOT NULL CHECK(decision IN ('verified','rejected')),
 review_note text NOT NULL CHECK(review_note=trim(review_note) AND length(review_note) BETWEEN 1 AND 2000),
 reviewed_by uuid NOT NULL REFERENCES auth.users(id),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE bito_portal_private.brokerage_role_evidence_withdrawals (
 evidence_id uuid PRIMARY KEY REFERENCES bito_portal_private.brokerage_role_evidence(id),
 reason text NOT NULL CHECK(reason=trim(reason) AND length(reason) BETWEEN 1 AND 2000),
 withdrawn_by uuid NOT NULL REFERENCES auth.users(id),
 withdrawn_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE bito_portal_private.brokerage_role_conflict_reviews (
 id uuid PRIMARY KEY,
 object_id uuid NOT NULL,
 role_revision integer NOT NULL,
 seller_id uuid NOT NULL REFERENCES public.relaties(id),
 side text NOT NULL CHECK(side IN ('koper','verkoper')),
 -- Canonical inventory snapshot only. Complete authoritative collection is a future gate.
 obligation_inventory jsonb NOT NULL CHECK(jsonb_typeof(obligation_inventory)='array' AND octet_length(obligation_inventory::text)<=262144),
 obligation_fingerprint text NOT NULL CHECK(obligation_fingerprint=encode(sha256(convert_to(obligation_inventory::text,'UTF8')),'hex')),
 review_note text NOT NULL CHECK(review_note=trim(review_note) AND length(review_note) BETWEEN 1 AND 2000),
 reviewed_by uuid NOT NULL REFERENCES auth.users(id),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(object_id,role_revision) REFERENCES bito_portal_private.brokerage_role_drafts(object_id,revision)
);
CREATE INDEX brokerage_role_conflict_scope_idx ON bito_portal_private.brokerage_role_conflict_reviews(object_id,role_revision,reviewed_at DESC);

CREATE FUNCTION bito_portal_private.review_role_evidence_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE d record; actor uuid; source_evidence record; expected_kind text;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Evidence history is append-only' USING ERRCODE='42501'; END IF;
 IF TG_TABLE_NAME='brokerage_role_evidence' THEN
  actor:=NEW.registered_by;
  NEW.registered_at:=clock_timestamp();
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.object_id::text,78220));
  SELECT r.* INTO d FROM bito_portal_private.brokerage_role_drafts r WHERE r.object_id=NEW.object_id ORDER BY revision DESC LIMIT 1;
  IF NOT FOUND OR d.revision<>NEW.role_revision OR d.proposed_side NOT IN ('koper','verkoper')
   OR NOT EXISTS(SELECT 1 FROM public.objecten o WHERE o.id=NEW.object_id AND o.soft_deleted_at IS NULL AND NOT o.is_archived AND (d.seller_id=o.verkoper_relatie_id OR d.seller_id=o.eigenaar_relatie_id))
   OR NOT EXISTS(SELECT 1 FROM public.relaties p WHERE p.id=d.seller_id AND p.soft_deleted_at IS NULL)
   OR NOT EXISTS(SELECT 1 FROM public.relaties p WHERE p.id=NEW.party_id AND p.soft_deleted_at IS NULL)
  THEN RAISE EXCEPTION 'Current object, revision or party unavailable' USING ERRCODE='42501'; END IF;
  IF (NEW.kind IN ('seller_choice','publication_permission','seller_engagement','seller_fee') AND NEW.party_id<>d.seller_id)
   OR (NEW.kind IN ('seller_engagement','seller_fee') AND d.proposed_side<>'verkoper')
   OR (NEW.kind IN ('buyer_engagement','buyer_fee') AND (d.proposed_side<>'koper' OR NEW.party_id=d.seller_id))
  THEN RAISE EXCEPTION 'Evidence role or party mismatch' USING ERRCODE='42501'; END IF;
  expected_kind:=CASE NEW.kind WHEN 'seller_choice' THEN 'seller_mandate' WHEN 'publication_permission' THEN 'seller_mandate' WHEN 'buyer_engagement' THEN 'buyer_fee' ELSE NEW.kind END;
  IF NOT EXISTS(SELECT 1 FROM bito_portal_private.agreement_document_releases r JOIN bito_portal_private.agreement_template_versions v ON v.id=r.snapshot_id
   WHERE r.id=NEW.release_id AND r.snapshot_id=NEW.snapshot_id AND r.template_key=v.template_key AND v.kind=expected_kind
   AND v.body_hash=NEW.body_hash AND v.body_hash=encode(sha256(convert_to(v.body,'UTF8')),'hex') AND r.released_at<=NEW.agreed_at)
  THEN RAISE EXCEPTION 'Evidence document version mismatch' USING ERRCODE='42501'; END IF;
 ELSIF TG_TABLE_NAME IN ('brokerage_role_evidence_reviews','brokerage_role_evidence_withdrawals') THEN
  SELECT e.* INTO source_evidence FROM bito_portal_private.brokerage_role_evidence e WHERE e.id=NEW.evidence_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Evidence unavailable' USING ERRCODE='42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(source_evidence.object_id::text,78220));
  IF TG_TABLE_NAME='brokerage_role_evidence_reviews' THEN
   actor:=NEW.reviewed_by;
   NEW.reviewed_at:=clock_timestamp();
   IF EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_evidence_withdrawals w WHERE w.evidence_id=NEW.evidence_id)
   OR NEW.reviewed_at<source_evidence.registered_at
   THEN RAISE EXCEPTION 'Evidence withdrawn or review chronology invalid' USING ERRCODE='42501'; END IF;
   IF NEW.decision='verified' AND source_evidence.expires_at IS NOT NULL AND source_evidence.expires_at<=NEW.reviewed_at
   THEN RAISE EXCEPTION 'Expired evidence' USING ERRCODE='42501'; END IF;
  ELSE
   actor:=NEW.withdrawn_by;
   NEW.withdrawn_at:=clock_timestamp();
   IF NEW.withdrawn_at<source_evidence.registered_at OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_evidence_reviews r WHERE r.evidence_id=NEW.evidence_id AND r.reviewed_at>NEW.withdrawn_at)
   THEN RAISE EXCEPTION 'Withdrawal chronology invalid' USING ERRCODE='42501'; END IF;
  END IF;
 ELSIF TG_TABLE_NAME='brokerage_role_conflict_reviews' THEN
  actor:=NEW.reviewed_by;
  NEW.reviewed_at:=clock_timestamp();
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.object_id::text,78220));
  SELECT r.* INTO d FROM bito_portal_private.brokerage_role_drafts r WHERE r.object_id=NEW.object_id ORDER BY revision DESC LIMIT 1;
  IF NOT FOUND OR d.revision<>NEW.role_revision OR d.proposed_side<>NEW.side OR d.seller_id IS DISTINCT FROM NEW.seller_id
   OR NOT EXISTS(SELECT 1 FROM public.objecten o WHERE o.id=NEW.object_id AND o.soft_deleted_at IS NULL AND NOT o.is_archived AND (d.seller_id=o.verkoper_relatie_id OR d.seller_id=o.eigenaar_relatie_id))
   OR NOT EXISTS(SELECT 1 FROM public.relaties p WHERE p.id=d.seller_id AND p.soft_deleted_at IS NULL)
  THEN RAISE EXCEPTION 'Conflict review scope mismatch' USING ERRCODE='42501'; END IF;
 ELSE RAISE EXCEPTION 'Unexpected evidence relation' USING ERRCODE='42501';
 END IF;
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles u WHERE u.user_id=actor AND u.role::text='admin')
 THEN RAISE EXCEPTION 'Evidence reviewer not authorized' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $fn$;

-- Revoke all explicit/default rights on NEW objects only, including PUBLIC.
-- No role memberships, existing tables or functions are changed.
DO $close$
DECLARE t text; a record;
BEGIN
 FOREACH t IN ARRAY ARRAY['brokerage_role_evidence','brokerage_role_evidence_reviews','brokerage_role_evidence_withdrawals','brokerage_role_conflict_reviews'] LOOP
  EXECUTE format('ALTER TABLE bito_portal_private.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE bito_portal_private.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON TABLE bito_portal_private.%I FROM PUBLIC',t);
  FOR a IN SELECT DISTINCT x.grantee FROM pg_class c CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) x WHERE c.oid=to_regclass('bito_portal_private.'||t) AND x.grantee<>c.relowner AND x.grantee<>0 LOOP
   EXECUTE format('REVOKE ALL ON TABLE bito_portal_private.%I FROM %I',t,pg_get_userbyid(a.grantee));
  END LOOP;
  EXECUTE format('CREATE TRIGGER evidence_insert_history_guard BEFORE INSERT OR UPDATE OR DELETE ON bito_portal_private.%I FOR EACH ROW EXECUTE FUNCTION bito_portal_private.review_role_evidence_guard()',t);
  EXECUTE format('CREATE TRIGGER evidence_truncate_history_guard BEFORE TRUNCATE ON bito_portal_private.%I FOR EACH STATEMENT EXECUTE FUNCTION bito_portal_private.review_role_evidence_guard()',t);
 END LOOP;
 REVOKE ALL ON FUNCTION bito_portal_private.review_role_evidence_guard() FROM PUBLIC;
 FOR a IN SELECT DISTINCT x.grantee FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x WHERE p.oid='bito_portal_private.review_role_evidence_guard()'::regprocedure AND x.grantee<>p.proowner AND x.grantee<>0 LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION bito_portal_private.review_role_evidence_guard() FROM %I',pg_get_userbyid(a.grantee));
 END LOOP;
END $close$;
-- No role confirmation table or callable write endpoint in this closed increment.

-- END EVIDENCE CORE
DO $evidence_closed$
DECLARE t text; r record; owner_oid oid:=(SELECT oid FROM pg_roles WHERE rolname=current_user); rel oid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='bito_portal_private.review_role_evidence_guard()'::regprocedure AND proowner=owner_oid AND NOT prosecdef AND proconfig=ARRAY['search_path=pg_catalog'] AND prosrc=$expected_evidence$
DECLARE d record; actor uuid; source_evidence record; expected_kind text;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Evidence history is append-only' USING ERRCODE='42501'; END IF;
 IF TG_TABLE_NAME='brokerage_role_evidence' THEN
  actor:=NEW.registered_by;
  NEW.registered_at:=clock_timestamp();
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.object_id::text,78220));
  SELECT r.* INTO d FROM bito_portal_private.brokerage_role_drafts r WHERE r.object_id=NEW.object_id ORDER BY revision DESC LIMIT 1;
  IF NOT FOUND OR d.revision<>NEW.role_revision OR d.proposed_side NOT IN ('koper','verkoper')
   OR NOT EXISTS(SELECT 1 FROM public.objecten o WHERE o.id=NEW.object_id AND o.soft_deleted_at IS NULL AND NOT o.is_archived AND (d.seller_id=o.verkoper_relatie_id OR d.seller_id=o.eigenaar_relatie_id))
   OR NOT EXISTS(SELECT 1 FROM public.relaties p WHERE p.id=d.seller_id AND p.soft_deleted_at IS NULL)
   OR NOT EXISTS(SELECT 1 FROM public.relaties p WHERE p.id=NEW.party_id AND p.soft_deleted_at IS NULL)
  THEN RAISE EXCEPTION 'Current object, revision or party unavailable' USING ERRCODE='42501'; END IF;
  IF (NEW.kind IN ('seller_choice','publication_permission','seller_engagement','seller_fee') AND NEW.party_id<>d.seller_id)
   OR (NEW.kind IN ('seller_engagement','seller_fee') AND d.proposed_side<>'verkoper')
   OR (NEW.kind IN ('buyer_engagement','buyer_fee') AND (d.proposed_side<>'koper' OR NEW.party_id=d.seller_id))
  THEN RAISE EXCEPTION 'Evidence role or party mismatch' USING ERRCODE='42501'; END IF;
  expected_kind:=CASE NEW.kind WHEN 'seller_choice' THEN 'seller_mandate' WHEN 'publication_permission' THEN 'seller_mandate' WHEN 'buyer_engagement' THEN 'buyer_fee' ELSE NEW.kind END;
  IF NOT EXISTS(SELECT 1 FROM bito_portal_private.agreement_document_releases r JOIN bito_portal_private.agreement_template_versions v ON v.id=r.snapshot_id
   WHERE r.id=NEW.release_id AND r.snapshot_id=NEW.snapshot_id AND r.template_key=v.template_key AND v.kind=expected_kind
   AND v.body_hash=NEW.body_hash AND v.body_hash=encode(sha256(convert_to(v.body,'UTF8')),'hex') AND r.released_at<=NEW.agreed_at)
  THEN RAISE EXCEPTION 'Evidence document version mismatch' USING ERRCODE='42501'; END IF;
 ELSIF TG_TABLE_NAME IN ('brokerage_role_evidence_reviews','brokerage_role_evidence_withdrawals') THEN
  SELECT e.* INTO source_evidence FROM bito_portal_private.brokerage_role_evidence e WHERE e.id=NEW.evidence_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Evidence unavailable' USING ERRCODE='42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(source_evidence.object_id::text,78220));
  IF TG_TABLE_NAME='brokerage_role_evidence_reviews' THEN
   actor:=NEW.reviewed_by;
   NEW.reviewed_at:=clock_timestamp();
   IF EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_evidence_withdrawals w WHERE w.evidence_id=NEW.evidence_id)
   OR NEW.reviewed_at<source_evidence.registered_at
   THEN RAISE EXCEPTION 'Evidence withdrawn or review chronology invalid' USING ERRCODE='42501'; END IF;
   IF NEW.decision='verified' AND source_evidence.expires_at IS NOT NULL AND source_evidence.expires_at<=NEW.reviewed_at
   THEN RAISE EXCEPTION 'Expired evidence' USING ERRCODE='42501'; END IF;
  ELSE
   actor:=NEW.withdrawn_by;
   NEW.withdrawn_at:=clock_timestamp();
   IF NEW.withdrawn_at<source_evidence.registered_at OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_evidence_reviews r WHERE r.evidence_id=NEW.evidence_id AND r.reviewed_at>NEW.withdrawn_at)
   THEN RAISE EXCEPTION 'Withdrawal chronology invalid' USING ERRCODE='42501'; END IF;
  END IF;
 ELSIF TG_TABLE_NAME='brokerage_role_conflict_reviews' THEN
  actor:=NEW.reviewed_by;
  NEW.reviewed_at:=clock_timestamp();
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.object_id::text,78220));
  SELECT r.* INTO d FROM bito_portal_private.brokerage_role_drafts r WHERE r.object_id=NEW.object_id ORDER BY revision DESC LIMIT 1;
  IF NOT FOUND OR d.revision<>NEW.role_revision OR d.proposed_side<>NEW.side OR d.seller_id IS DISTINCT FROM NEW.seller_id
   OR NOT EXISTS(SELECT 1 FROM public.objecten o WHERE o.id=NEW.object_id AND o.soft_deleted_at IS NULL AND NOT o.is_archived AND (d.seller_id=o.verkoper_relatie_id OR d.seller_id=o.eigenaar_relatie_id))
   OR NOT EXISTS(SELECT 1 FROM public.relaties p WHERE p.id=d.seller_id AND p.soft_deleted_at IS NULL)
  THEN RAISE EXCEPTION 'Conflict review scope mismatch' USING ERRCODE='42501'; END IF;
 ELSE RAISE EXCEPTION 'Unexpected evidence relation' USING ERRCODE='42501';
 END IF;
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles u WHERE u.user_id=actor AND u.role::text='admin')
 THEN RAISE EXCEPTION 'Evidence reviewer not authorized' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $expected_evidence$)
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid='bito_portal_private.review_role_evidence_guard()'::regprocedure AND a.grantee<>p.proowner)
 THEN RAISE EXCEPTION 'Evidence trigger function source or rights mismatch'; END IF;
 FOREACH t IN ARRAY ARRAY['brokerage_role_evidence','brokerage_role_evidence_reviews','brokerage_role_evidence_withdrawals','brokerage_role_conflict_reviews'] LOOP
  rel:=to_regclass('bito_portal_private.'||t);
  IF rel IS NULL OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=rel AND relkind='r' AND relowner=owner_oid AND relrowsecurity AND relforcerowsecurity)
  OR EXISTS(SELECT 1 FROM pg_policy WHERE polrelid=rel)
  OR EXISTS(SELECT 1 FROM pg_class c CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a WHERE c.oid=rel AND a.grantee<>c.relowner)
  OR EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid=rel AND a.attacl IS NOT NULL)
  OR (SELECT count(*) FROM pg_trigger WHERE tgrelid=rel AND NOT tgisinternal)<>2
  OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid=rel AND tgname='evidence_insert_history_guard' AND tgtype=31 AND tgenabled='O' AND tgfoid='bito_portal_private.review_role_evidence_guard()'::regprocedure)
  OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid=rel AND tgname='evidence_truncate_history_guard' AND tgtype=34 AND tgenabled='O' AND tgfoid='bito_portal_private.review_role_evidence_guard()'::regprocedure)
  THEN RAISE EXCEPTION 'Evidence table owner, RLS, ACL or trigger mismatch: %',t; END IF;
  FOR r IN SELECT oid,rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') OR left(rolname::text,12)='bito_portal_' OR left(rolname::text,18)='bito_connect_exec_' OR rolname LIKE 'bito_role_session_%' LOOP
   IF has_table_privilege(r.oid,rel,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(r.oid,rel,'SELECT,INSERT,UPDATE,REFERENCES') OR has_function_privilege(r.oid,'bito_portal_private.review_role_evidence_guard()','EXECUTE')
   THEN RAISE EXCEPTION 'Unexpected evidence access: %',r.rolname; END IF;
  END LOOP;
  EXECUTE format('SELECT count(*) AS n FROM bito_portal_private.%I',t) INTO r;
  IF r.n<>0 THEN RAISE EXCEPTION 'Evidence table not empty: %',t; END IF;
 END LOOP;
 IF (SELECT count(*) FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid WHERE t.relnamespace='bito_portal_private'::regnamespace AND t.relname IN ('brokerage_role_evidence','brokerage_role_evidence_reviews','brokerage_role_evidence_withdrawals','brokerage_role_conflict_reviews') AND c.contype='f' AND c.convalidated)<>12
 OR (SELECT count(*) FROM pg_index i JOIN pg_class t ON t.oid=i.indrelid WHERE t.relnamespace='bito_portal_private'::regnamespace AND t.relname IN ('brokerage_role_evidence','brokerage_role_evidence_reviews','brokerage_role_evidence_withdrawals','brokerage_role_conflict_reviews') AND i.indisvalid AND i.indisready)<>6
 THEN RAISE EXCEPTION 'Evidence FK or index mismatch'; END IF;
END $evidence_closed$;

DO $count_delta$ BEGIN
 IF (SELECT count(*) FROM pg_class WHERE relnamespace='bito_portal_private'::regnamespace AND relkind='r')<>55
 OR (SELECT count(*) FROM pg_class WHERE relnamespace='bito_portal_private'::regnamespace AND relkind='i')<>101
 THEN RAISE EXCEPTION 'Unexpected evidence catalog delta'; END IF;
END $count_delta$;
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
DO $installed$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='bito_portal_private.agreement_template_drafts'::regclass AND conname='agreement_template_drafts_kind_check' AND contype='c' AND convalidated AND pg_get_constraintdef(oid)='CHECK ((kind = ANY (ARRAY[''platform_nda''::text, ''object_nda_clause''::text, ''buyer_fee''::text, ''seller_mandate''::text, ''terms_of_use''::text, ''privacy_notice''::text, ''intermediary_agreement''::text, ''seller_engagement''::text, ''seller_fee''::text])))')
 THEN RAISE EXCEPTION 'Installed document catalog or database identity differs'; END IF;
END $installed$;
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
DO $transport_sources$ BEGIN
 IF (SELECT prosrc FROM pg_proc WHERE oid='bito_portal_private.role_transport_session_read(uuid,uuid,uuid)'::regprocedure) IS DISTINCT FROM $rolebody$
DECLARE r record;
BEGIN
 IF p_actor IS NULL OR p_session IS NULL OR bito_portal_private.runtime_internal_session_exists(p_actor,p_session) IS DISTINCT FROM true OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin')
 OR p_object IS NULL OR NOT EXISTS(SELECT 1 FROM public.objecten WHERE id=p_object AND soft_deleted_at IS NULL)
 THEN RAISE EXCEPTION 'Role draft access denied' USING ERRCODE='42501'; END IF;
 SELECT revision,proposed_side,seller_id,change_reason INTO r FROM bito_portal_private.brokerage_role_drafts WHERE object_id=p_object ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND THEN RETURN jsonb_build_object('objectId',p_object,'revision',0,'proposedSide','onbekend','sellerId',NULL,'changeReason',NULL,'status','niet_ingesteld'); END IF;
 RETURN jsonb_build_object('objectId',p_object,'revision',r.revision,'proposedSide',r.proposed_side,'sellerId',r.seller_id,'changeReason',r.change_reason,'status','concept');
END $rolebody$
 OR (SELECT prosrc FROM pg_proc WHERE oid='bito_portal_private.role_transport_session_append(uuid,uuid,uuid,integer,text,uuid,text)'::regprocedure) IS DISTINCT FROM $rolebody$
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
END $rolebody$
 THEN RAISE EXCEPTION 'Installed session transport function source differs'; END IF;
END $transport_sources$;
DO $installed_closed$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR (SELECT count(*) FROM pg_roles WHERE rolname LIKE 'bito_role_session_%')<>4
 OR EXISTS(SELECT 1 FROM pg_stat_activity WHERE usename LIKE 'bito_role_session_%')
 OR (SELECT count(*) FROM pg_roles WHERE left(rolname::text,12)='bito_portal_' AND rolcanlogin)<>9
 OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='bito_portal_private.brokerage_role_drafts'::regclass AND relrowsecurity AND relforcerowsecurity AND pg_get_userbyid(relowner)='postgres')
 OR (SELECT count(*) FROM pg_proc WHERE oid IN ('bito_portal_private.review_brokerage_role_draft_read(uuid,uuid)'::regprocedure,'bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text)'::regprocedure) AND NOT prosecdef AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=pg_catalog'])<>2
 OR EXISTS(SELECT 1 FROM pg_roles r WHERE (r.rolname IN ('anon','authenticated','service_role') OR left(r.rolname::text,12)='bito_portal_' OR left(r.rolname::text,18)='bito_connect_exec_' OR r.rolname LIKE 'bito_role_session_%') AND (
 has_function_privilege(r.oid,'bito_portal_private.review_brokerage_role_draft_read(uuid,uuid)','EXECUTE') OR has_function_privilege(r.oid,'bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text)','EXECUTE')))
 THEN RAISE EXCEPTION 'Closed installation identity, owner or login guard failed'; END IF;
END $installed_closed$;

SELECT 'ROLE_EVIDENCE_CLOSED_REHEARSAL_PASS' AS result;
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
DO $installed$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='bito_portal_private.agreement_template_drafts'::regclass AND conname='agreement_template_drafts_kind_check' AND contype='c' AND convalidated AND pg_get_constraintdef(oid)='CHECK ((kind = ANY (ARRAY[''platform_nda''::text, ''object_nda_clause''::text, ''buyer_fee''::text, ''seller_mandate''::text, ''terms_of_use''::text, ''privacy_notice''::text, ''intermediary_agreement''::text, ''seller_engagement''::text, ''seller_fee''::text])))')
 THEN RAISE EXCEPTION 'Installed document catalog or database identity differs'; END IF;
END $installed$;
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
DO $transport_sources$ BEGIN
 IF (SELECT prosrc FROM pg_proc WHERE oid='bito_portal_private.role_transport_session_read(uuid,uuid,uuid)'::regprocedure) IS DISTINCT FROM $rolebody$
DECLARE r record;
BEGIN
 IF p_actor IS NULL OR p_session IS NULL OR bito_portal_private.runtime_internal_session_exists(p_actor,p_session) IS DISTINCT FROM true OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin')
 OR p_object IS NULL OR NOT EXISTS(SELECT 1 FROM public.objecten WHERE id=p_object AND soft_deleted_at IS NULL)
 THEN RAISE EXCEPTION 'Role draft access denied' USING ERRCODE='42501'; END IF;
 SELECT revision,proposed_side,seller_id,change_reason INTO r FROM bito_portal_private.brokerage_role_drafts WHERE object_id=p_object ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND THEN RETURN jsonb_build_object('objectId',p_object,'revision',0,'proposedSide','onbekend','sellerId',NULL,'changeReason',NULL,'status','niet_ingesteld'); END IF;
 RETURN jsonb_build_object('objectId',p_object,'revision',r.revision,'proposedSide',r.proposed_side,'sellerId',r.seller_id,'changeReason',r.change_reason,'status','concept');
END $rolebody$
 OR (SELECT prosrc FROM pg_proc WHERE oid='bito_portal_private.role_transport_session_append(uuid,uuid,uuid,integer,text,uuid,text)'::regprocedure) IS DISTINCT FROM $rolebody$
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
END $rolebody$
 THEN RAISE EXCEPTION 'Installed session transport function source differs'; END IF;
END $transport_sources$;
DO $installed_closed$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR (SELECT count(*) FROM pg_roles WHERE rolname LIKE 'bito_role_session_%')<>4
 OR EXISTS(SELECT 1 FROM pg_stat_activity WHERE usename LIKE 'bito_role_session_%')
 OR (SELECT count(*) FROM pg_roles WHERE left(rolname::text,12)='bito_portal_' AND rolcanlogin)<>9
 OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='bito_portal_private.brokerage_role_drafts'::regclass AND relrowsecurity AND relforcerowsecurity AND pg_get_userbyid(relowner)='postgres')
 OR (SELECT count(*) FROM pg_proc WHERE oid IN ('bito_portal_private.review_brokerage_role_draft_read(uuid,uuid)'::regprocedure,'bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text)'::regprocedure) AND NOT prosecdef AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=pg_catalog'])<>2
 OR EXISTS(SELECT 1 FROM pg_roles r WHERE (r.rolname IN ('anon','authenticated','service_role') OR left(r.rolname::text,12)='bito_portal_' OR left(r.rolname::text,18)='bito_connect_exec_' OR r.rolname LIKE 'bito_role_session_%') AND (
 has_function_privilege(r.oid,'bito_portal_private.review_brokerage_role_draft_read(uuid,uuid)','EXECUTE') OR has_function_privilege(r.oid,'bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text)','EXECUTE')))
 THEN RAISE EXCEPTION 'Closed installation identity, owner or login guard failed'; END IF;
END $installed_closed$;
DO $evidence_pre$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>current_user
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR NOT rolcreaterole OR NOT rolbypassrls))
 OR (SELECT count(*) FROM pg_class WHERE relnamespace='bito_portal_private'::regnamespace AND relkind='r')<>51
 OR (SELECT count(*) FROM pg_class WHERE relnamespace='bito_portal_private'::regnamespace AND relkind='i')<>95
 OR EXISTS(SELECT 1 FROM pg_class WHERE relnamespace='bito_portal_private'::regnamespace AND relname IN ('brokerage_role_evidence','brokerage_role_evidence_reviews','brokerage_role_evidence_withdrawals','brokerage_role_conflict_reviews'))
 OR to_regprocedure('bito_portal_private.review_role_evidence_guard()') IS NOT NULL
 OR EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE enabled IS DISTINCT FROM false OR external_issuer IS NOT NULL)
 THEN RAISE EXCEPTION 'Evidence schema precondition failed'; END IF;
END $evidence_pre$;

SELECT 'ROLE_EVIDENCE_CLOSED_ROLLBACK_VERIFIED' AS result;
COMMIT;
