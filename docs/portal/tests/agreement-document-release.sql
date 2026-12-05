\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Official document numbering is independent of internal approved snapshots.
-- This registry does not activate investor terms or change existing pins.
create table bito_portal_private.agreement_document_releases(
 id uuid primary key default gen_random_uuid(),
 template_key text not null references bito_portal_private.agreement_template_drafts(template_key),
 official_version integer not null check(official_version>0),
 snapshot_id uuid not null unique references bito_portal_private.agreement_template_versions(id),
 released_by uuid not null references auth.users(id),
 released_at timestamptz not null default now(),
 unique(template_key,official_version)
);
alter table bito_portal_private.agreement_document_releases enable row level security;
revoke all on bito_portal_private.agreement_document_releases from public,anon,authenticated,service_role,portal_ci_template_writer,portal_ci_terms_worker,portal_ci_agreement_user,portal_ci_offer_reader;
grant select,insert on bito_portal_private.agreement_document_releases to portal_ci_template_executor;
create policy document_release_read on bito_portal_private.agreement_document_releases for select to portal_ci_template_executor using(true);
create policy document_release_insert on bito_portal_private.agreement_document_releases for insert to portal_ci_template_executor with check(true);
create function bito_portal_private.runtime_document_release(p_actor uuid,p_key text,p_revision integer,p_snapshot uuid,p_expected_release uuid)
returns jsonb language plpgsql security definer set search_path='' as $release$
declare d bito_portal_private.agreement_template_drafts%rowtype;
 s bito_portal_private.agreement_template_versions%rowtype;
 prev bito_portal_private.agreement_document_releases%rowtype;
 result bito_portal_private.agreement_document_releases%rowtype;
 old_snapshot bito_portal_private.agreement_template_versions%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_key is null or p_key!~'^[a-z][a-z0-9_]{0,79}$' or p_revision is null or p_revision<1 or p_snapshot is null then raise exception 'invalid_document_release';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_key,739145));
 select * into d from bito_portal_private.agreement_template_drafts where template_key=p_key;
 if not found or d.revision is distinct from p_revision then raise exception 'template_revision_conflict';end if;
 select * into s from bito_portal_private.agreement_template_versions where id=p_snapshot and template_key=p_key and draft_revision=p_revision;
 if not found or s.kind is distinct from d.kind or s.language is distinct from d.language or s.title is distinct from d.title or s.body is distinct from d.body then raise exception 'approved_snapshot_required';end if;
 select * into prev from bito_portal_private.agreement_document_releases where template_key=p_key order by official_version desc limit 1;
 if prev.snapshot_id=p_snapshot then result:=prev;
 else
  if prev.id is distinct from p_expected_release then raise exception 'document_release_conflict';end if;
  if prev.id is not null then
   select * into strict old_snapshot from bito_portal_private.agreement_template_versions where id=prev.snapshot_id;
   if old_snapshot.title=s.title and old_snapshot.body=s.body and old_snapshot.kind=s.kind and old_snapshot.language=s.language then raise exception 'document_unchanged';end if;
  end if;
  insert into bito_portal_private.agreement_document_releases(template_key,official_version,snapshot_id,released_by)
  values(p_key,coalesce(prev.official_version,0)+1,p_snapshot,p_actor) returning * into result;
 end if;
 return jsonb_build_object('key',p_key,'id',result.id,'versie',result.official_version,'snapshotId',result.snapshot_id,'hash',s.body_hash,'vrijgegevenOp',result.released_at);
end $release$;
grant create on schema bito_portal_private to portal_ci_template_executor;
alter function bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid) owner to portal_ci_template_executor;
revoke create on schema bito_portal_private from portal_ci_template_executor;
revoke all on function bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid) from public,anon,authenticated,service_role,portal_ci_terms_worker,portal_ci_agreement_user,portal_ci_offer_reader;
grant execute on function bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid) to portal_ci_template_writer;
commit;
