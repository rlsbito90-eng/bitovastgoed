-- REVIEW ONLY. Exact current status command baseline 6bab28bef92b0c23a3d193227ae48490.
-- Read operations use a coherent statement snapshot, not exclusive writer
-- locks. The source gate remains mandatory on mutating commands.
DO $guard$ BEGIN
 IF current_database()<>'typed_render_review' OR current_user<>session_user THEN RAISE EXCEPTION 'Disposable read status fixture required';END IF;
END $guard$;
CREATE FUNCTION bito_portal_private.review_typed_read_status(p_pub uuid,p_revision integer,p_account uuid,p_relation uuid,p_contact uuid,p_action text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE refs jsonb; obj uuid; perm uuid; bound uuid; pin record; a record; target uuid; doc_kind text; v record; bps integer; n integer;
 at_time timestamptz:=statement_timestamp();
BEGIN
 IF p_action IS NULL OR p_action NOT IN ('detail','media','brochure','interesse','introductie','bezichtiging','bod') THEN RETURN 'geen_toegang';END IF;
 SELECT * INTO a FROM bito_portal_private.accounts WHERE id=p_account AND status='goedgekeurd' AND relatie_id=p_relation AND contactpersoon_id=p_contact AND approved_at IS NOT NULL AND approved_at<=at_time;
 IF NOT FOUND THEN RETURN 'geen_toegang';END IF;
 SELECT p.object_id,pv.toestemming_versie INTO obj,perm FROM bito_portal_private.publications p JOIN bito_portal_private.publication_versions pv ON pv.publication_id=p.id AND pv.revision=p.released_revision
 WHERE p.id=p_pub AND p.status='gepubliceerd' AND p.released_revision=p_revision;
 IF NOT FOUND THEN RETURN 'geen_toegang';END IF;
 BEGIN
 refs:=bito_portal_private.review_typed_read_role(obj,at_time);
 bound:=bito_portal_private.review_role_bound_publication_permission(obj,(refs->>'conflict_review_id')::uuid,(refs->>'permission_id')::uuid,at_time);
 IF perm IS NULL OR bound IS DISTINCT FROM perm OR NOT EXISTS(
 SELECT 1 FROM bito_portal_private.exclusive_release_pins x JOIN bito_portal_private.brokerage_role_mandate_bindings m ON m.mandate_id=x.mandate_id AND m.conflict_review_id=(refs->>'conflict_review_id')::uuid
 WHERE x.publication_id=p_pub AND x.revision=p_revision AND m.seller_permission_id=bound) THEN RETURN 'niet_ingesteld';END IF;
 PERFORM bito_portal_private.review_assert_typed_terms_binding(p_pub,p_revision,obj,(refs->>'role_revision')::integer,refs->>'side',(refs->>'buyer_release_id')::uuid,NULL,NULL,NULL,false,at_time);
 EXCEPTION WHEN insufficient_privilege THEN RETURN 'niet_ingesteld';
 END;
 SELECT * INTO pin FROM bito_portal_private.terms_release_pins WHERE publication_id=p_pub AND revision=p_revision;
 IF NOT FOUND THEN RETURN 'niet_ingesteld';END IF;
 FOREACH doc_kind IN ARRAY ARRAY['object_nda','buyer_fee'] LOOP
  target:=CASE doc_kind WHEN 'object_nda' THEN pin.object_nda_version ELSE pin.buyer_fee_version END;
  IF target IS NULL OR (doc_kind='buyer_fee' AND NOT (p_action=ANY(pin.fee_actions))) THEN CONTINUE;END IF;
  SELECT * INTO v FROM bito_portal_private.terms_versions WHERE id=target;
  IF NOT FOUND THEN RETURN 'niet_ingesteld';END IF;
  bps:=NULL;
  IF doc_kind='buyer_fee' THEN SELECT basis_points INTO bps FROM bito_portal_private.object_fee_metadata WHERE terms_id=target;IF NOT FOUND THEN RETURN 'niet_ingesteld';END IF;END IF;
  SELECT count(*) INTO n FROM bito_portal_private.terms_evidence e WHERE e.version_id=target AND e.terms_hash=v.terms_hash
   AND e.account_id=p_account AND e.relation_id=p_relation AND e.contact_id=p_contact AND e.authority_attested
   AND e.accepted_at>=greatest(v.valid_from,pin.pinned_at,a.approved_at) AND e.accepted_at<=at_time
   AND (e.valid_until IS NULL OR e.valid_until>at_time)
   AND e.receipt_publication_id=p_pub AND e.receipt_publication_revision=p_revision AND e.receipt_fee_bp IS NOT DISTINCT FROM bps
   AND NOT EXISTS(SELECT 1 FROM bito_portal_private.terms_evidence_withdrawals w WHERE w.evidence_id=e.id);
  IF n<>1 THEN RETURN CASE doc_kind WHEN 'object_nda' THEN 'object_nda_verplicht' ELSE 'fee_verplicht' END;END IF;
 END LOOP;
 RETURN 'toegestaan';
END $fn$;
REVOKE ALL ON FUNCTION bito_portal_private.review_typed_read_status(uuid,integer,uuid,uuid,uuid,text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION bito_portal_private.versioned_agreement_status(p_issuer text, p_subject text, p_id uuid, p_revision integer, p_action text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare a bito_portal_private.accounts%rowtype;
 pin bito_portal_private.terms_release_pins%rowtype;
 current_platform uuid; v_id uuid; typed_status text;
begin
 if p_id is null or p_revision is null or p_revision<1 or p_action is null or p_action not in ('detail','media','brochure','interesse','introductie','bezichtiging','bod') then return 'geen_toegang';end if;
 if not exists(select 1 from bito_portal_private.eligible_offers_internal(p_issuer,p_subject,null,p_id,1) x where x.id=p_id and x.revision=p_revision) then return 'geen_toegang';end if;
 select ac.* into a from bito_portal_private.accounts ac join public.relaties r on r.id=ac.relatie_id and r.soft_deleted_at is null where ac.identity_issuer=p_issuer and ac.identity_subject=p_subject and ac.status='goedgekeurd';
 if not found then return 'geen_toegang';end if;
 select * into pin from bito_portal_private.terms_release_pins where publication_id=p_id and revision=p_revision;
 if not found then return 'niet_ingesteld';end if;
 -- No fallback to an older platform version after expiry or withdrawal.
 select id into current_platform from bito_portal_private.terms_versions where kind='platform_nda' and object_id is null and valid_from<=now() order by version_no desc limit 1;
 if current_platform is distinct from pin.platform_version then return 'niet_ingesteld';end if;
 foreach v_id in array array[pin.platform_version,pin.object_nda_version,pin.buyer_fee_version] loop
  if v_id is not null and not exists(
   select 1 from bito_portal_private.terms_versions v
   where v.id=v_id and v.valid_from<=now() and (v.valid_until is null or v.valid_until>now())
   and not exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id)
  ) then return 'niet_ingesteld';end if;
 end loop;
 typed_status:=bito_portal_private.review_typed_read_status(p_id,p_revision,a.id,a.relatie_id,a.contactpersoon_id,p_action);
 if typed_status IN ('geen_toegang','niet_ingesteld') then return typed_status;end if;
 if bito_portal_private.current_object_terms(pin.platform_version,a.id,a.relatie_id,a.contactpersoon_id) is null then return 'platform_nda_verplicht';end if;
 return typed_status;
end $function$;
REVOKE ALL ON FUNCTION bito_portal_private.versioned_agreement_status(text,text,uuid,integer,text) FROM PUBLIC;
