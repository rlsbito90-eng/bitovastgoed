-- Disposable provider rehearsal ONLY. No production migration or CRM backfill.
-- Intake is separately written by a trusted ingestion identity; capture has no
-- permission to create or change the digest, or to read arbitrary source rows.
create schema bito_ci_media_registry;
revoke all on schema bito_ci_media_registry from public,anon,authenticated,service_role;
create table bito_ci_media_registry.intake (
 intake_id uuid primary key,
 object_id uuid not null,
 source text not null check(source in ('foto','document')),
 source_id uuid not null,
 source_version text not null,
 path text not null,
 kind text not null check(kind in ('foto','document','plattegrond')),
 bytes integer not null check(bytes between 1 and 20971520),
 digest text not null check(digest ~ '^[0-9a-f]{64}$'),
 active boolean not null default true,
 unique(object_id,source,source_id,source_version),
 unique(path,source_version)
);
create table bito_ci_media_registry.snapshots (
 intake_id uuid primary key references bito_ci_media_registry.intake(intake_id),
 snapshot_id uuid not null unique
);
alter table bito_ci_media_registry.intake enable row level security;
alter table bito_ci_media_registry.snapshots enable row level security;
revoke all on all tables in schema bito_ci_media_registry from public,anon,authenticated,service_role;
-- Local GC journal: inventory rows are seeded by the trusted fixture owner only.
create table bito_ci_media_registry.gc_inventory (
 snapshot_id uuid primary key,
 object_id uuid not null,
 digest text not null check(digest ~ '^[0-9a-f]{64}p_object uuid,p_source text,p_id uuid,p_version text)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('intakeId',i.intake_id,'objectId',i.object_id,'source',i.source,'sourceId',i.source_id,
 'descriptor',jsonb_build_object('path',i.path,'kind',i.kind,'bytes',i.bytes,'sourceVersion',i.source_version),'sha256',i.digest)
 from bito_ci_media_registry.intake i
 where i.object_id=p_object and i.source=p_source and i.source_id=p_id and i.source_version=p_version and i.active
$$;
create function bito_ci_media_registry.register(p_object uuid,p_source text,p_id uuid,p_version text,p_intake uuid,p_binding jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare i bito_ci_media_registry.intake%rowtype; s uuid; expected jsonb;
begin
 select * into i from bito_ci_media_registry.intake where intake_id=p_intake and object_id=p_object and source=p_source and source_id=p_id and source_version=p_version for update;
 if not found or not i.active then raise exception 'intake unavailable' using errcode='42501';end if;
 expected:=jsonb_build_object('sourcePath',i.path,'sourceKind',i.kind,'sourceBytes',i.bytes,'sourceVersion',i.source_version,'sha256',i.digest);
 if p_binding is null or jsonb_typeof(p_binding)<>'object' or (p_binding-'snapshotId') is distinct from expected
 or not coalesce(p_binding->>'snapshotId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',false) then
 raise exception 'binding mismatch' using errcode='42501';end if;
 -- Serialize registration and GC on the candidate snapshot ID. A claim is
 -- irreversible, including after a Storage failure or completed removal.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_binding->>'snapshotId',584203));
 if exists(select 1 from bito_ci_media_registry.gc_inventory g where g.snapshot_id=(p_binding->>'snapshotId')::uuid and g.claimed_at is not null) then
 raise exception 'snapshot fenced' using errcode='42501';end if;
 insert into bito_ci_media_registry.snapshots(intake_id,snapshot_id) values(i.intake_id,(p_binding->>'snapshotId')::uuid) on conflict(intake_id) do nothing;
 select snapshot_id into strict s from bito_ci_media_registry.snapshots where intake_id=i.intake_id;
 return jsonb_build_object('intakeId',i.intake_id,'objectId',i.object_id,'source',i.source,'sourceId',i.source_id,'binding',expected||jsonb_build_object('snapshotId',s));
end $$;
create function bito_ci_media_registry.binding(p_descriptor jsonb)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('sourcePath',i.path,'sourceKind',i.kind,'sourceBytes',i.bytes,'sourceVersion',i.source_version,'sha256',i.digest,'snapshotId',s.snapshot_id)
 from bito_ci_media_registry.intake i join bito_ci_media_registry.snapshots s using(intake_id)
 where i.active and p_descriptor=jsonb_build_object('path',i.path,'kind',i.kind,'bytes',i.bytes,'sourceVersion',i.source_version)
$$;
create function bito_ci_media_registry.gc_claim(p_object uuid,p_snapshot uuid,p_digest text,p_created timestamptz)
returns boolean language plpgsql volatile security definer set search_path='' as $
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_snapshot::text,584203));
 -- Historical references protect snapshots even after intake revocation.
 if exists(select 1 from bito_ci_media_registry.snapshots where snapshot_id=p_snapshot) then return false;end if;
 update bito_ci_media_registry.gc_inventory set claimed_at=clock_timestamp()
 where snapshot_id=p_snapshot and object_id=p_object and digest=p_digest and created_at=p_created
 and created_at<=clock_timestamp()-interval '24 hours' and claimed_at is null;
 return found;
end $;
create function bito_ci_media_registry.gc_complete(p_object uuid,p_snapshot uuid,p_digest text)
returns boolean language plpgsql volatile security definer set search_path='' as $
begin
 update bito_ci_media_registry.gc_inventory set deleted_at=clock_timestamp()
 where snapshot_id=p_snapshot and object_id=p_object and digest=p_digest and claimed_at is not null and deleted_at is null;
 return found;
end $;
revoke all on all functions in schema bito_ci_media_registry from public,anon,authenticated,service_role;
-- Login is provisioned with random credentials by the isolated harness.
-- No grants on tables, no CREATE privilege, no provider role membership.
),
 created_at timestamptz not null,
 claimed_at timestamptz,
 deleted_at timestamptz,
 check(deleted_at is null or claimed_at is not null)
);
alter table bito_ci_media_registry.gc_inventory enable row level security;
revoke all on bito_ci_media_registry.gc_inventory from public,anon,authenticated,service_role;
create function bito_ci_media_registry.resolve(p_object uuid,p_source text,p_id uuid,p_version text)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('intakeId',i.intake_id,'objectId',i.object_id,'source',i.source,'sourceId',i.source_id,
 'descriptor',jsonb_build_object('path',i.path,'kind',i.kind,'bytes',i.bytes,'sourceVersion',i.source_version),'sha256',i.digest)
 from bito_ci_media_registry.intake i
 where i.object_id=p_object and i.source=p_source and i.source_id=p_id and i.source_version=p_version and i.active
$$;
create function bito_ci_media_registry.register(p_object uuid,p_source text,p_id uuid,p_version text,p_intake uuid,p_binding jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare i bito_ci_media_registry.intake%rowtype; s uuid; expected jsonb;
begin
 select * into i from bito_ci_media_registry.intake where intake_id=p_intake and object_id=p_object and source=p_source and source_id=p_id and source_version=p_version for update;
 if not found or not i.active then raise exception 'intake unavailable' using errcode='42501';end if;
 expected:=jsonb_build_object('sourcePath',i.path,'sourceKind',i.kind,'sourceBytes',i.bytes,'sourceVersion',i.source_version,'sha256',i.digest);
 if p_binding is null or jsonb_typeof(p_binding)<>'object' or (p_binding-'snapshotId') is distinct from expected
 or not coalesce(p_binding->>'snapshotId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',false) then
 raise exception 'binding mismatch' using errcode='42501';end if;
 insert into bito_ci_media_registry.snapshots(intake_id,snapshot_id) values(i.intake_id,(p_binding->>'snapshotId')::uuid) on conflict(intake_id) do nothing;
 select snapshot_id into strict s from bito_ci_media_registry.snapshots where intake_id=i.intake_id;
 return jsonb_build_object('intakeId',i.intake_id,'objectId',i.object_id,'source',i.source,'sourceId',i.source_id,'binding',expected||jsonb_build_object('snapshotId',s));
end $$;
create function bito_ci_media_registry.binding(p_descriptor jsonb)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('sourcePath',i.path,'sourceKind',i.kind,'sourceBytes',i.bytes,'sourceVersion',i.source_version,'sha256',i.digest,'snapshotId',s.snapshot_id)
 from bito_ci_media_registry.intake i join bito_ci_media_registry.snapshots s using(intake_id)
 where i.active and p_descriptor=jsonb_build_object('path',i.path,'kind',i.kind,'bytes',i.bytes,'sourceVersion',i.source_version)
$$;
revoke all on all functions in schema bito_ci_media_registry from public,anon,authenticated,service_role;
-- Login is provisioned with random credentials by the isolated harness.
-- No grants on tables, no CREATE privilege, no provider role membership.
