-- Review candidate only: not a migration or an authorization to publish.
-- Authoritative sources must be read in the caller's eventual locked transaction.
-- The registry is derived from the exact internal typed field registry, excluding
-- privacy (manual rewrite) and c08 (bespoke review). No client-supplied template body.
CREATE FUNCTION bito_portal_private.review_render_released_template(
 p_release uuid, p_profile_revision integer, p_values jsonb
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path TO 'pg_catalog'
AS $fn$
DECLARE
 registry constant jsonb := $registry${"buyer_fee_nl":{"kind":"buyer_fee","fields":[{"label":"Volledige juridische naam achter Bito Vastgoed","id":"operator_name","type":"operator"},{"label":"adres en KvK","id":"operator_address_kvk","type":"operator"},{"label":"object/project, transactieomvang en publicatierevisie","id":"transaction_scope","type":"text"},{"label":"afgesproken werkzaamheden, waaronder introductie, onderzoek, onderhandeling en begeleiding","id":"buyer_work","type":"text"},{"label":"exact percentage","id":"fee_bp","type":"bps"},{"label":"exact omschreven overeengekomen koopsom / grondslag","id":"fee_basis","type":"text"},{"label":"overeengekomen betalingsmoment en termijn","id":"payment","type":"text"}]},"intermediary_agreement_nl":{"kind":"intermediary_agreement","fields":[{"label":"Juridische namen, adressen, KvK-nummers en vertegenwoordigers","id":"parties","type":"text"},{"label":"gekozen bemiddelingsrol Bito Vastgoed","id":"brokerage_role","type":"role"},{"label":"opdrachtgever, betaler, vergoeding, grondslag, btw, verschuldigdheid, opeisbaarheid, factuurwijze en verdeling","id":"commercial_split","type":"text"},{"label":"concrete propositie en periode","id":"scope_period","type":"text"}]},"object_nda_c01_nl":{"kind":"object_nda_clause","fields":[]},"object_nda_c02_nl":{"kind":"object_nda_clause","fields":[]},"object_nda_c03_nl":{"kind":"object_nda_clause","fields":[{"label":"documenten","id":"document_scope","type":"text"}]},"object_nda_c04_nl":{"kind":"object_nda_clause","fields":[]},"object_nda_c05_nl":{"kind":"object_nda_clause","fields":[{"label":"ontvangers/rollen","id":"recipient_scope","type":"text"}]},"object_nda_c06_nl":{"kind":"object_nda_clause","fields":[{"label":"aantal","id":"confidentiality_years","type":"years"}]},"object_nda_c07_nl":{"kind":"object_nda_clause","fields":[]},"platform_nda_nl":{"kind":"platform_nda","fields":[{"label":"Volledige juridische naam","id":"operator_name","type":"operator"},{"label":"plaats","id":"operator_place","type":"operator"},{"label":"adres","id":"operator_address","type":"operator"},{"label":"nummer","id":"operator_kvk","type":"operator"}]},"seller_engagement_nl":{"kind":"seller_engagement","fields":[{"label":"Juridische naam verkoper, KvK, adres en bevoegde vertegenwoordiger","id":"seller_identity","type":"text"},{"label":"juridische naam achter Bito Vastgoed, KvK, adres","id":"operator_identity","type":"operator"},{"label":"object, transactieomvang en verkoopdoel","id":"sale_scope","type":"text"},{"label":"overeengekomen werkzaamheden, waaronder positionering, selectie van kopers, introductie, onderhandelingen en begeleiding","id":"seller_work","type":"text"},{"label":"geen / exact omschreven exclusiviteit, uitzonderingen en duur","id":"sales_exclusivity","type":"text"},{"label":"ingangsdatum, duur, beëindigingsvoorwaarden","id":"engagement_duration","type":"text"}]},"seller_fee_nl":{"kind":"seller_fee","fields":[{"label":"Juridische naam verkoper, KvK, adres en bevoegde vertegenwoordiger","id":"seller_identity","type":"text"},{"label":"juridische naam achter Bito Vastgoed, KvK, adres","id":"operator_identity","type":"operator"},{"label":"object, transactieomvang, referentie verkoopbemiddelingsopdracht en publicatierevisie","id":"fee_scope","type":"text"},{"label":"exact percentage","id":"fee_bp","type":"bps"},{"label":"exact omschreven overeengekomen koopsom / grondslag","id":"fee_basis","type":"text"},{"label":"overeengekomen betalingsmoment en termijn","id":"payment","type":"text"},{"label":"trigger, opeisbaarheid en betalingswijze indien toepasselijk","id":"other_transaction_terms","type":"text"},{"label":"exacte periode; uitgangspunt 12 maanden","id":"tail_months","type":"months"},{"label":"specificatie","id":"existing_relations","type":"text"}]},"seller_mandate_nl":{"kind":"seller_mandate","fields":[{"label":"Juridische naam verkoper, KvK, adres en bevoegde vertegenwoordiger","id":"seller_identity","type":"text"},{"label":"juridische naam achter Bito Vastgoed, KvK, adres","id":"operator_identity","type":"operator"},{"label":"object, eigendom, adres en verkoopomvang","id":"mandate_scope","type":"text"},{"label":"kopersbemiddeling / verkopersbemiddeling; één keuze","id":"brokerage_role","type":"role"},{"label":"afgesproken distributiekanalen","id":"channels","type":"text"},{"label":"overeengekomen duur; uitgangspunt 45 dagen","id":"publication_days","type":"days"},{"label":"overeengekomen startwijze; uitgangspunt eerste vrijgegeven publicatie","id":"start_mode","type":"start"},{"label":"exacte uitzonderingen","id":"exceptions","type":"text"},{"label":"datum of expliciet geen","id":"publication_deadline","type":"date"},{"label":"besloten / geselecteerde relaties of accounts","id":"audience","type":"text"},{"label":"overeengekomen niveau","id":"location_visibility","type":"text"},{"label":"specificatie","id":"media_nda_scope","type":"text"}]},"terms_of_use_nl":{"kind":"terms_of_use","fields":[{"label":"juridische exploitant, adres, KvK en contactgegevens","id":"operator_contact_identity","type":"operator"},{"label":"contact","id":"operator_contact","type":"operator"}]}}$registry$::jsonb;
 src record; profile jsonb; spec jsonb; field jsonb; expected_keys text[];
 raw jsonb; val text; rendered text := ''; remainder text; label text;
 at_pos integer; field_id text; typ text; num integer; dt date;
 operator_identity text; profile_latest integer;
BEGIN
 IF p_release IS NULL OR p_profile_revision IS NULL OR p_profile_revision<1
    OR jsonb_typeof(p_values) IS DISTINCT FROM 'object'
    OR octet_length(p_values::text)>65536 THEN RAISE EXCEPTION 'invalid_render_input'; END IF;
 SELECT d.id AS release_id,d.template_key,d.official_version,d.snapshot_id,
 v.draft_revision,v.kind,v.language,v.title,v.body,v.body_hash,
 r.id AS review_id,r.reviewer,r.review_reference
 INTO src
 FROM bito_portal_private.agreement_document_releases d
 JOIN bito_portal_private.agreement_template_versions v ON v.id=d.snapshot_id
 JOIN bito_portal_private.agreement_template_reviews r ON r.id=v.review_id
 WHERE d.id=p_release AND v.template_key=d.template_key AND r.template_key=d.template_key
 AND r.revision=v.draft_revision AND r.kind=v.kind AND r.language=v.language
 AND r.title=v.title AND r.body=v.body AND r.recorded_at<=v.approved_at
 AND v.approved_at<=d.released_at AND d.official_version>0
 AND length(btrim(r.reviewer))>0 AND length(btrim(r.review_reference))>0;
 IF NOT FOUND THEN RAISE EXCEPTION 'verified_release_required'; END IF;
 IF EXISTS(SELECT 1 FROM bito_portal_private.agreement_document_releases d
    WHERE d.template_key=src.template_key AND d.official_version>src.official_version)
 THEN RAISE EXCEPTION 'release_superseded'; END IF;
 IF src.body_hash IS DISTINCT FROM encode(sha256(convert_to(src.body,'UTF8')),'hex')
    OR length(btrim(src.title)) NOT BETWEEN 1 AND 200 OR length(btrim(src.body)) NOT BETWEEN 1 AND 12000
 THEN RAISE EXCEPTION 'release_hash_mismatch'; END IF;
 spec:=registry->src.template_key;
 IF spec IS NULL OR spec->>'kind' IS DISTINCT FROM src.kind OR src.language IS DISTINCT FROM 'nl'
 THEN RAISE EXCEPTION 'template_requires_separate_review'; END IF;
 SELECT max(revision) INTO profile_latest FROM bito_portal_private.operator_profile_revisions;
 SELECT fields INTO profile FROM bito_portal_private.operator_profile_revisions WHERE revision=p_profile_revision;
 IF p_profile_revision IS DISTINCT FROM profile_latest OR bito_portal_private.operator_fields_valid(profile) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'current_operator_profile_required'; END IF;
 SELECT coalesce(array_agg(f->>'id'),ARRAY[]::text[]) INTO expected_keys
 FROM jsonb_array_elements(spec->'fields') f WHERE f->>'type'<>'operator';
 IF (SELECT count(*) FROM jsonb_object_keys(p_values))<>cardinality(expected_keys)
    OR NOT(p_values ?& expected_keys) THEN RAISE EXCEPTION 'parameter_set_mismatch'; END IF;
 operator_identity:=(profile->>'legalName')||', '||(profile->>'address')||', '||(profile->>'place')||', KvK '||(profile->>'kvk');
 remainder:=src.body;
 FOR field IN SELECT f FROM jsonb_array_elements(spec->'fields') f LOOP
  label:='['||(field->>'label')||']'; field_id:=field->>'id'; typ:=field->>'type';
  at_pos:=strpos(remainder,label);
  IF at_pos=0 OR substr(remainder,1,at_pos-1)~'[\[\]{}]' THEN RAISE EXCEPTION 'template_mapping_changed'; END IF;
  raw:=p_values->field_id;
  CASE typ
   WHEN 'operator' THEN
    val:=CASE field_id
      WHEN 'operator_name' THEN profile->>'legalName'
      WHEN 'operator_place' THEN profile->>'place'
      WHEN 'operator_address' THEN profile->>'address'
      WHEN 'operator_kvk' THEN profile->>'kvk'
      WHEN 'operator_address_kvk' THEN (profile->>'address')||', '||(profile->>'place')||', KvK '||(profile->>'kvk')
      WHEN 'operator_identity' THEN operator_identity
      WHEN 'operator_contact_identity' THEN operator_identity||', '||(profile->>'contact')
      WHEN 'operator_contact' THEN profile->>'contact' ELSE NULL END;
   WHEN 'text' THEN
    IF jsonb_typeof(raw) IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'invalid_parameter'; END IF;
    val:=raw#>>'{}';
    -- Conservative canonical strings; normalize before submitting, never trim secretly.
    IF val IS NULL OR length(val) NOT BETWEEN 1 AND 4000 OR val<>btrim(val)
      OR val~'^[[:space:]]|[[:space:]]$' THEN RAISE EXCEPTION 'invalid_parameter'; END IF;
   WHEN 'bps','years','days','months' THEN
    IF jsonb_typeof(raw) IS DISTINCT FROM 'number' OR raw::text!~'^[1-9][0-9]{0,4}$'
    THEN RAISE EXCEPTION 'invalid_parameter'; END IF;
    num:=raw::text::integer;
    IF num>(CASE typ WHEN 'bps' THEN 10000 WHEN 'years' THEN 30 WHEN 'days' THEN 3650 ELSE 120 END)
    THEN RAISE EXCEPTION 'invalid_parameter'; END IF;
    val:=CASE typ WHEN 'bps' THEN replace(to_char(num::numeric/100,'FM990.00'),'.',',')
       WHEN 'days' THEN num::text||' dagen' WHEN 'months' THEN num::text||' maanden' ELSE num::text END;
   WHEN 'role' THEN
    val:=raw#>>'{}'; IF jsonb_typeof(raw) IS DISTINCT FROM 'string' OR val NOT IN ('kopersbemiddeling','verkopersbemiddeling') THEN RAISE EXCEPTION 'invalid_parameter'; END IF;
   WHEN 'start' THEN
    IF jsonb_typeof(raw) IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'invalid_parameter'; END IF;
    val:=CASE raw#>>'{}' WHEN 'publicatie' THEN 'eerste vrijgegeven publicatie' WHEN 'akkoord' THEN 'datum van akkoord' WHEN 'handmatig' THEN 'afzonderlijk overeengekomen ingangsdatum' ELSE NULL END;
   WHEN 'date' THEN
    val:=raw#>>'{}';
    IF jsonb_typeof(raw) IS DISTINCT FROM 'string' OR val!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'invalid_parameter'; END IF;
    dt:=val::date;
    IF to_char(dt,'YYYY-MM-DD')<>val THEN RAISE EXCEPTION 'invalid_parameter'; END IF;
    val:=to_char(dt,'DD-MM-YYYY');
   ELSE RAISE EXCEPTION 'template_requires_separate_review';
  END CASE;
  IF val IS NULL OR length(val)=0 OR val~'[\[\]{}]' OR regexp_replace(val,E'[\n\r\t]','','g')~'[[:cntrl:]]'
  THEN RAISE EXCEPTION 'invalid_parameter'; END IF;
  rendered:=rendered||substr(remainder,1,at_pos-1)||val;
  remainder:=substr(remainder,at_pos+length(label));
 END LOOP;
 rendered:=rendered||remainder;
 IF length(btrim(rendered)) NOT BETWEEN 1 AND 12000 OR rendered~'[\[\]{}]'
 THEN RAISE EXCEPTION 'unresolved_template_parameter'; END IF;
 RETURN jsonb_build_object('status','render_review_only','releaseId',src.release_id,'snapshotId',src.snapshot_id,
  'reviewId',src.review_id,'key',src.template_key,'kind',src.kind,'officialVersion',src.official_version,
  'sourceRevision',src.draft_revision,'sourceHash',src.body_hash,'operatorRevision',p_profile_revision,
  'title',src.title,'titleHash',encode(sha256(convert_to(src.title,'UTF8')),'hex'),
  'text',rendered,'renderedHash',encode(sha256(convert_to(rendered,'UTF8')),'hex'),
  'parameters',p_values);
END $fn$;
REVOKE ALL ON FUNCTION bito_portal_private.review_render_released_template(uuid,integer,jsonb) FROM PUBLIC;
-- No role grants, runtime hooks, approval, storage writes or exposure in this candidate.
