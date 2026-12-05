\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Read exact approved snapshots and official release numbers, never mutable draft text.
create function bito_portal_private.runtime_template_history(p_actor uuid,p_key text)
returns jsonb language plpgsql stable security definer set search_path='' as $history$
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_key is null or p_key!~'^[a-z][a-z0-9_]{0,79}$' then raise exception 'invalid_template_command';end if;
 return jsonb_build_object('key',p_key,'items',coalesce((
  select jsonb_agg(jsonb_build_object('snapshotId',q.id,'conceptRevisie',q.draft_revision,'titel',q.title,'tekst',q.body,'hash',q.body_hash,'goedgekeurdOp',q.approved_at,'reviewer',q.reviewer,'reviewReference',q.review_reference,'releaseId',q.release_id,'versie',q.official_version,'vrijgegevenOp',q.released_at) order by q.version_no desc)
  from (select v.*,r.reviewer,r.review_reference,d.id as release_id,d.official_version,d.released_at
   from bito_portal_private.agreement_template_versions v
   join bito_portal_private.agreement_template_reviews r on r.id=v.review_id
   left join bito_portal_private.agreement_document_releases d on d.snapshot_id=v.id
   where v.template_key=p_key and (v.id in (select x.id from bito_portal_private.agreement_template_versions x where x.template_key=p_key order by x.version_no desc limit 99) or d.id=(select x.id from bito_portal_private.agreement_document_releases x where x.template_key=p_key order by x.official_version desc limit 1)) order by v.version_no desc limit 100) q
 ),'[]'::jsonb));
end $history$;
grant create on schema bito_portal_private to portal_ci_template_executor;
alter function bito_portal_private.runtime_template_history(uuid,text) owner to portal_ci_template_executor;
revoke create on schema bito_portal_private from portal_ci_template_executor;
revoke all on function bito_portal_private.runtime_template_history(uuid,text) from public,anon,authenticated,service_role,portal_ci_terms_worker,portal_ci_agreement_user,portal_ci_offer_reader;
grant execute on function bito_portal_private.runtime_template_history(uuid,text) to portal_ci_template_writer;
commit;
