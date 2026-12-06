-- Read-only Bito Connect V1 preflight. Run against an explicitly verified CRM
-- database, before any installation. Does not read customer records, role
-- passwords, settings values or auth data. Not a migration or release approval.
-- The 86 columns are derived from fresh candidate rehearsal's scoped grants
-- at c4e2daec6153f30cee7360d6bb84ee76583da64b. Column presence alone is
-- not type, trigger semantics, RLS or constraint parity.
WITH required(t,c) AS (VALUES
 ('relaties','bedrijfsnaam'),
 ('relaties','id'),
 ('relaties','kvk_nummer'),
 ('relaties','soft_deleted_at'),
 ('relaties','vestigingsadres'),
 ('relaties','vestigingsland'),
 ('relaties','vestigingsplaats'),
 ('relaties','vestigingspostcode'),
 ('relatie_contactpersonen','email'),
 ('relatie_contactpersonen','id'),
 ('relatie_contactpersonen','naam'),
 ('relatie_contactpersonen','relatie_id'),
 ('objecten','aanbieder_relatie_id'),
 ('objecten','eigenaar_relatie_id'),
 ('objecten','id'),
 ('objecten','is_archived'),
 ('objecten','soft_deleted_at'),
 ('objecten','status'),
 ('objecten','verkoper_relatie_id'),
 ('object_fotos','bestandsgrootte_bytes'),
 ('object_fotos','id'),
 ('object_fotos','is_plattegrond'),
 ('object_fotos','object_id'),
 ('object_fotos','storage_path'),
 ('object_fotos','updated_at'),
 ('object_documenten','bestandsgrootte_bytes'),
 ('object_documenten','bestandsnaam'),
 ('object_documenten','created_at'),
 ('object_documenten','documenttype'),
 ('object_documenten','id'),
 ('object_documenten','mime_type'),
 ('object_documenten','object_id'),
 ('object_documenten','storage_path'),
 ('object_documenten','vertrouwelijk'),
 ('object_pipeline','id'),
 ('object_pipeline','interesse_niveau'),
 ('object_pipeline','object_id'),
 ('object_pipeline','pipeline_fase'),
 ('object_pipeline','relatie_id'),
 ('object_pipeline','soft_deleted_at'),
 ('object_pipeline','updated_at'),
 ('biedingen','bedrag'),
 ('biedingen','bieddatum'),
 ('biedingen','bod_karakter'),
 ('biedingen','bron'),
 ('biedingen','currency'),
 ('biedingen','dd_voorbehoud'),
 ('biedingen','financieringsvoorbehoud'),
 ('biedingen','geldig_tot'),
 ('biedingen','gewenste_levering'),
 ('biedingen','id'),
 ('biedingen','kosten_type'),
 ('biedingen','object_id'),
 ('biedingen','object_pipeline_id'),
 ('biedingen','offer_type'),
 ('biedingen','relatie_id'),
 ('biedingen','richting'),
 ('biedingen','status'),
 ('biedingen','voorwaarden'),
 ('user_roles','role'),
 ('user_roles','user_id'),
 ('taken','created_at'),
 ('taken','deadline'),
 ('taken','id'),
 ('taken','object_id'),
 ('taken','owner_user_id'),
 ('taken','prioriteit'),
 ('taken','relatie_id'),
 ('taken','soft_deleted_at'),
 ('taken','source_id'),
 ('taken','source_kind'),
 ('taken','source_slot'),
 ('taken','status'),
 ('taken','titel'),
 ('taken','type_taak'),
 ('notification_events','body'),
 ('notification_events','event_type'),
 ('notification_events','metadata'),
 ('notification_events','occurrence_key'),
 ('notification_events','priority'),
 ('notification_events','resolved_at'),
 ('notification_events','source_id'),
 ('notification_events','source_type'),
 ('notification_events','title'),
 ('notification_events','updated_at'),
 ('notification_events','user_id')
), missing AS (
 SELECT r.* FROM required r LEFT JOIN information_schema.columns i
 ON i.table_schema='public' AND i.table_name=r.t AND i.column_name=r.c
 WHERE i.column_name IS NULL
), wanted(typ,labels) AS (VALUES
 ('pipeline_fase',ARRAY['match_gevonden','interesse_ontvangen','indicatieve_bieding','afgerond','afgevallen']),
 ('interesse_niveau',ARRAY['koud','lauw','warm','zeer_warm']),
 ('taak_prioriteit',ARRAY['laag','normaal','hoog','urgent']),
 ('taak_status',ARRAY['open','in_uitvoering','afgerond','wacht_op_reactie','geannuleerd']),
 ('biedingstatus',ARRAY['ontvangen','in_behandeling']),
 ('biedingtype',ARRAY['indicatief','schriftelijk']),
 ('bieding_richting',ARRAY['van_koper']),
 ('voorbehoud_status',ARRAY['geen','ja','onbekend','nader_te_bepalen'])
), actual AS (
 SELECT t.typname,array_agg(e.enumlabel::text) labels FROM pg_type t
 JOIN pg_namespace n ON n.oid=t.typnamespace JOIN pg_enum e ON e.enumtypid=t.oid
 WHERE n.nspname='public' GROUP BY t.typname
), absent_enums AS (
 SELECT w.typ FROM wanted w LEFT JOIN actual a ON a.typname=w.typ
 WHERE NOT coalesce(w.labels<@a.labels,false)
), required_triggers(t,n) AS (VALUES
 ('biedingen','log_biedingen_audit'),
 ('object_pipeline','trg_sync_pipeline_next_action_task'),
 ('taken','trg_bump_task_reminder_version'),
 ('taken','trg_initialize_source_task_reminder_policy'),
 ('taken','trg_set_taak_owner_user'),
 ('taken','trg_sync_task_reminder_event'),
 ('taken','trg_zz_ensure_task_notification_preferences')
), missing_triggers AS (
 SELECT r.* FROM required_triggers r WHERE NOT EXISTS(
 SELECT 1 FROM pg_trigger g JOIN pg_class c ON c.oid=g.tgrelid
 JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relname=r.t AND g.tgname=r.n
 AND NOT g.tgisinternal AND g.tgenabled IN ('O','A'))
), checks AS (
 SELECT
 (SELECT count(*) FROM required) AS required_columns,
 (SELECT count(*) FROM missing) AS missing_column_count,
 (SELECT count(*) FROM absent_enums) AS missing_enum_count,
 (SELECT count(*) FROM missing_triggers) AS missing_trigger_count,
 EXISTS(SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
 WHERE i.indrelid=to_regclass('public.taken') AND c.relname='uq_taken_active_source_slot_per_user'
 AND i.indisunique AND i.indisvalid AND i.indnkeyatts=4 AND i.indpred IS NOT NULL
 AND (SELECT array_agg(a.attname::text ORDER BY a.attname::text)
 FROM unnest(i.indkey::smallint[]) k JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=k)
 =ARRAY['owner_user_id','source_id','source_kind','source_slot']) AS active_task_unique_index,
 EXISTS(SELECT 1 FROM pg_index i WHERE i.indrelid=to_regclass('public.object_pipeline')
 AND i.indisunique AND i.indisvalid AND i.indnkeyatts=2 AND i.indpred IS NULL
 AND (SELECT array_agg(a.attname::text ORDER BY a.attname::text)
 FROM unnest(i.indkey::smallint[]) k JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=k)
 =ARRAY['object_id','relatie_id']) AS candidate_unique_pair,
 to_regnamespace('bito_portal_private') IS NULL AS connect_schema_absent,
 NOT EXISTS(SELECT 1 FROM pg_roles WHERE left(rolname::text,12)='bito_portal_' AND rolcanlogin) AS transport_closed
)
SELECT *,
 missing_column_count=0 AND missing_enum_count=0 AND missing_trigger_count=0
 AND active_task_unique_index AND candidate_unique_pair AND connect_schema_absent AND transport_closed
 AS structural_preflight_pass,
 (SELECT coalesce(jsonb_agg(to_jsonb(missing)),'[]'::jsonb) FROM missing) AS missing_columns,
 (SELECT coalesce(jsonb_agg(typ),'[]'::jsonb) FROM absent_enums) AS missing_enums,
 (SELECT coalesce(jsonb_agg(to_jsonb(missing_triggers)),'[]'::jsonb) FROM missing_triggers) AS missing_triggers,
 false AS release_approved
FROM checks;
