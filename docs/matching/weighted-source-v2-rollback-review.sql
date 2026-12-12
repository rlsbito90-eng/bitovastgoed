-- REVIEW PACKAGE ONLY. Do not execute against production without approval.
-- A separate versioned source; v1 is unchanged. No table or role changes.
-- This candidate is deliberately NOT executable by authenticated/anon.
-- Future reviewed installation must explicitly grant only authenticated EXECUTE
-- after rollback-only validation of session checks, RLS, completeness and ACLs.
BEGIN;
CREATE FUNCTION public.bito_matching_https_source_v2(p_object_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
  base jsonb;
  object_extra jsonb;
  profile_extra jsonb;
  result jsonb;
BEGIN
  -- Same transaction snapshot (STABLE), same caller, same v1 authorization.
  -- No direct supplemental reads before v1 has authenticated this session.
  base := public.bito_matching_https_source_v1(p_object_id);
  IF base->>'schema' IS DISTINCT FROM 'bito-matching-source-v1'
    OR base->>'complete' IS DISTINCT FROM 'true'
    OR base->>'actor' IS DISTINCT FROM auth.uid()::text
    OR base->>'object_id' IS DISTINCT FROM p_object_id::text
  THEN RAISE EXCEPTION 'Source unavailable' USING ERRCODE='22023'; END IF;

  SELECT jsonb_build_object(
    'id',o.id,'bouwjaar',o.bouwjaar,'oppervlakte',o.oppervlakte,
    'oppervlakte_gbo',o.oppervlakte_gbo,'oppervlakte_bvo',o.oppervlakte_bvo,
    'oppervlakte_vvo',o.oppervlakte_vvo,'energielabel_v2',o.energielabel_v2,
    'verhuurstatus',o.verhuurstatus,'leegstand_pct',o.leegstand_pct
  ) INTO STRICT object_extra
  FROM public.objecten o
  WHERE o.id=p_object_id AND o.soft_deleted_at IS NULL;
  IF object_extra->'leegstand_pct' IS DISTINCT FROM base->'object'->0->'leegstand_pct'
  THEN RAISE EXCEPTION 'Source changed' USING ERRCODE='22023'; END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id',p.id,'relatie_id',p.relatie_id,'status',p.status,
    'bouwjaar_min',p.bouwjaar_min,'bouwjaar_max',p.bouwjaar_max,
    'oppervlakte_min',p.oppervlakte_min,'oppervlakte_max',p.oppervlakte_max,
    'energielabel_min',p.energielabel_min,'verhuur_voorkeur',p.verhuur_voorkeur,
    'leegstand_max_pct',p.leegstand_max_pct,'walt_min',p.walt_min
  ) ORDER BY v.ord),'[]'::jsonb) INTO profile_extra
  FROM jsonb_array_elements(base->'profiles') WITH ORDINALITY AS v(item,ord)
  JOIN public.zoekprofielen p ON p.id=(v.item->>'id')::uuid
    AND p.relatie_id=(v.item->>'relatie_id')::uuid
    AND p.status::text=v.item->>'status';
  IF jsonb_array_length(profile_extra) IS DISTINCT FROM jsonb_array_length(base->'profiles')
  THEN RAISE EXCEPTION 'Incomplete supplemental source' USING ERRCODE='22023'; END IF;

  -- Surface basis and hard/soft rule confirmation are not established by
  -- these columns. No inference and no new scoring authorization here.
  result := jsonb_build_object(
    'schema','bito-matching-extended-source-v2','base',base,
    'object_extra',object_extra,'profile_extra',profile_extra,
    'area_basis',NULL,'criteria_confirmation',NULL
  );
  IF octet_length(result::text)>8388608 THEN
    RAISE EXCEPTION 'Source exceeds limits' USING ERRCODE='22023';
  END IF;
  RETURN result;
END;
$function$;
REVOKE ALL ON FUNCTION public.bito_matching_https_source_v2(uuid) FROM PUBLIC, anon, authenticated, service_role;
-- Intentionally no GRANT. No persistent installation in this review package.
ROLLBACK;
