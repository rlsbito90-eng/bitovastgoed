-- REVIEW ONLY. Settings are global to this single internal CRM, not per user.
BEGIN;
CREATE TABLE bito_pipeline_v2_private.settings (
 id boolean PRIMARY KEY DEFAULT true CHECK(id),
 revision bigint NOT NULL DEFAULT 0,
 weights jsonb NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 updated_by uuid
);
INSERT INTO bito_pipeline_v2_private.settings(weights) VALUES
 ('{"intake":5,"matching":10,"information":20,"indication_viewing":30,"bidding":50,"intent_dd":70,"agreement":90,"notary":95}');
CREATE TABLE bito_pipeline_v2_private.settings_events(
 revision bigint PRIMARY KEY, actor uuid NOT NULL, before_weights jsonb NOT NULL, after_weights jsonb NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE bito_pipeline_v2_private.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_pipeline_v2_private.settings_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bito_pipeline_v2_private.settings,bito_pipeline_v2_private.settings_events FROM PUBLIC,anon,authenticated;

CREATE FUNCTION bito_pipeline_v2_private.validate_weights(p_weights jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE k text; v numeric; prior numeric:=0;
BEGIN
 IF p_weights IS NULL OR jsonb_typeof(p_weights)<>'object' THEN RETURN false; END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(p_weights))<>8 THEN RETURN false; END IF;
 FOREACH k IN ARRAY ARRAY['intake','matching','information','indication_viewing','bidding','intent_dd','agreement','notary'] LOOP
  IF NOT p_weights?k OR jsonb_typeof(p_weights->k)<>'number' THEN RETURN false; END IF;
  v:=(p_weights->>k)::numeric;
  IF v<>trunc(v) OR v<prior OR v<0 OR v>99 THEN RETURN false; END IF;
  prior:=v;
 END LOOP;
 RETURN true;
END $$;
CREATE FUNCTION bito_pipeline_v2_private.read_settings() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE s bito_pipeline_v2_private.settings%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_intern_gebruiker(auth.uid()) THEN RAISE EXCEPTION 'Geen interne CRM-toegang' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT s FROM bito_pipeline_v2_private.settings WHERE id;
 RETURN jsonb_build_object('revision',s.revision,'weights',s.weights,'can_edit',public.has_role(auth.uid(),'admin'::public.app_role));
END $$;
CREATE FUNCTION bito_pipeline_v2_private.update_settings(p_revision bigint,p_weights jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s bito_pipeline_v2_private.settings%ROWTYPE; actor uuid:=auth.uid();
BEGIN
 IF actor IS NULL OR NOT public.has_role(actor,'admin'::public.app_role) THEN RAISE EXCEPTION 'Alleen CRM-beheerder' USING ERRCODE='42501'; END IF;
 IF NOT bito_pipeline_v2_private.validate_weights(p_weights) THEN RAISE EXCEPTION 'Acht oplopende gehele percentages tussen 0 en 99 vereist' USING ERRCODE='22023'; END IF;
 SELECT * INTO STRICT s FROM bito_pipeline_v2_private.settings WHERE id FOR UPDATE;
 IF p_revision IS DISTINCT FROM s.revision THEN RAISE EXCEPTION 'Instellingen zijn tussentijds gewijzigd' USING ERRCODE='40001'; END IF;
 IF s.weights IS DISTINCT FROM p_weights THEN
  INSERT INTO bito_pipeline_v2_private.settings_events(revision,actor,before_weights,after_weights) VALUES(s.revision+1,actor,s.weights,p_weights);
  UPDATE bito_pipeline_v2_private.settings SET revision=s.revision+1,weights=p_weights,updated_by=actor,updated_at=clock_timestamp() WHERE id;
 END IF;
 RETURN bito_pipeline_v2_private.read_settings();
END $$;
CREATE FUNCTION public.pipeline_v2_settings() RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT bito_pipeline_v2_private.read_settings() $$;
CREATE FUNCTION public.pipeline_v2_update_settings(p_revision bigint,p_weights jsonb) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT bito_pipeline_v2_private.update_settings(p_revision,p_weights) $$;
REVOKE ALL ON FUNCTION bito_pipeline_v2_private.validate_weights(jsonb),bito_pipeline_v2_private.read_settings(),bito_pipeline_v2_private.update_settings(bigint,jsonb),public.pipeline_v2_settings(),public.pipeline_v2_update_settings(bigint,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION bito_pipeline_v2_private.read_settings(),bito_pipeline_v2_private.update_settings(bigint,jsonb),public.pipeline_v2_settings(),public.pipeline_v2_update_settings(bigint,jsonb) TO authenticated;
COMMIT;
