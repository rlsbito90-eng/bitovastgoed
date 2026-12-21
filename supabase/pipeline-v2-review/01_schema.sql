-- REVIEW ONLY: not in supabase/migrations; no production execution.
-- Two files because PostgreSQL requires a committed new enum value before use.
BEGIN;
ALTER TYPE public.biedingstatus ADD VALUE IF NOT EXISTS 'afgesloten_archief';
ALTER TABLE public.objecten ADD COLUMN IF NOT EXISTS pipeline_revision bigint NOT NULL DEFAULT 0;
ALTER TABLE public.object_pipeline ADD COLUMN IF NOT EXISTS pipeline_revision bigint NOT NULL DEFAULT 0;
ALTER TABLE public.biedingen ADD COLUMN IF NOT EXISTS archive_previous_status public.biedingstatus,
  ADD COLUMN IF NOT EXISTS archive_closed_at timestamptz;
CREATE SCHEMA IF NOT EXISTS bito_pipeline_v2_private;
REVOKE ALL ON SCHEMA bito_pipeline_v2_private FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS bito_pipeline_v2_private.transition_events (
  actor_id uuid NOT NULL, request_id uuid NOT NULL, object_id uuid NOT NULL, entity_id uuid NOT NULL,
  kind text NOT NULL CHECK(kind IN ('object','candidate')),
  from_phase text NOT NULL, to_phase text NOT NULL,
  revision_before bigint NOT NULL, revision_after bigint NOT NULL,
  reason text NOT NULL, request jsonb NOT NULL, result jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(actor_id,request_id)
);
CREATE TABLE IF NOT EXISTS bito_pipeline_v2_private.archive_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), object_id uuid NOT NULL,
  actor_id uuid, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  object_revision bigint NOT NULL, reason text,
  closed_offers jsonb NOT NULL, last_buyer jsonb, last_external jsonb,
  last_buyer_order text NOT NULL, last_external_order text NOT NULL
);
ALTER TABLE bito_pipeline_v2_private.transition_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_pipeline_v2_private.archive_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA bito_pipeline_v2_private FROM PUBLIC, anon, authenticated;
COMMIT;
