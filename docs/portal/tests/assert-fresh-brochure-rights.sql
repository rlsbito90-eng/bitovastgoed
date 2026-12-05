-- Disposable worker rehearsal, never operational credentials or dispatch.
create role portal_ci_fresh_brochure_executor nologin noinherit nobypassrls;
create role portal_ci_fresh_brochure_worker nologin noinherit nobypassrls;
grant usage on schema bito_portal_private to portal_ci_fresh_brochure_executor,portal_ci_fresh_brochure_worker;
grant usage on schema public to portal_ci_fresh_brochure_executor;
grant select on bito_portal_private.settings,bito_portal_private.publications,bito_portal_private.publication_versions,bito_portal_private.exclusive_release_pins,bito_portal_private.exclusive_mandates,bito_portal_private.seller_permissions,bito_portal_private.media_releases,bito_portal_private.prepared_media,bito_portal_private.prepared_media_source_bindings,bito_portal_private.released_brochures,bito_portal_private.brochure_jobs to portal_ci_fresh_brochure_executor;
grant select(id,status,is_archived,soft_deleted_at,eigenaar_relatie_id,verkoper_relatie_id,aanbieder_relatie_id) on public.objecten to portal_ci_fresh_brochure_executor;
-- Only seller identity and deletion status are needed for the live mandate gate.
grant select(id,soft_deleted_at) on public.relaties to portal_ci_fresh_brochure_executor;
grant select(id,object_id,storage_path,is_plattegrond,bestandsgrootte_bytes,updated_at) on public.object_fotos to portal_ci_fresh_brochure_executor;
grant select(id,object_id,storage_path,documenttype,bestandsgrootte_bytes,created_at,vertrouwelijk,mime_type,bestandsnaam) on public.object_documenten to portal_ci_fresh_brochure_executor;
grant update(status,attempts,next_attempt,lease_token,lease_until) on bito_portal_private.brochure_jobs to portal_ci_fresh_brochure_executor;
grant insert(publication_id,revision,data) on bito_portal_private.released_brochures to portal_ci_fresh_brochure_executor;
do $policies$
declare t text;
begin
 foreach t in array array['settings','publications','publication_versions','exclusive_release_pins','exclusive_mandates','seller_permissions','media_releases','prepared_media','prepared_media_source_bindings','released_brochures','brochure_jobs'] loop
  execute format('create policy fresh_brochure_read on bito_portal_private.%I for select to portal_ci_fresh_brochure_executor using(true)',t);
 end loop;
 foreach t in array array['objecten','object_fotos','object_documenten','relaties'] loop
  execute format('create policy fresh_brochure_read on public.%I for select to portal_ci_fresh_brochure_executor using(true)',t);
 end loop;
end $policies$;
create policy fresh_brochure_job_update on bito_portal_private.brochure_jobs for update to portal_ci_fresh_brochure_executor using(true) with check(true);
create policy fresh_brochure_insert on bito_portal_private.released_brochures for insert to portal_ci_fresh_brochure_executor with check(true);
grant execute on function bito_portal_private.exclusive_release_active(uuid,integer),bito_portal_private.crm_object_available(uuid),bito_portal_private.crm_media_source(uuid,text,uuid),bito_portal_private.prepared_media_source_current(uuid,uuid,bytea) to portal_ci_fresh_brochure_executor;
grant create on schema bito_portal_private to portal_ci_fresh_brochure_executor;
do $owners$
declare f regprocedure;
begin
 foreach f in array array['bito_portal_private.runtime_brochure_input(uuid,integer)'::regprocedure,'bito_portal_private.runtime_brochure_image(uuid,integer,uuid,text)'::regprocedure,'bito_portal_private.runtime_store_brochure(uuid,integer,uuid,text,bytea)'::regprocedure,'bito_portal_private.runtime_claim_brochure_job()'::regprocedure,'bito_portal_private.runtime_finish_brochure_job(uuid,integer,uuid)'::regprocedure] loop
  execute format('alter function %s owner to portal_ci_fresh_brochure_executor',f);
  execute format('alter function %s security definer',f);
  execute format('grant execute on function %s to portal_ci_fresh_brochure_worker',f);
 end loop;
end $owners$;
revoke create on schema bito_portal_private from portal_ci_fresh_brochure_executor;
-- Restrict the fixture queue to the current publication. These changes are
-- synthetic only; reset the pre-existing sample PDF to exercise real insertion.
update bito_portal_private.brochure_jobs set status='vervallen',lease_token=null,lease_until=null;
delete from bito_portal_private.released_brochures where publication_id=current_setting('bito.fresh_test_publication')::uuid and revision=3;
update bito_portal_private.brochure_jobs set status='wachtrij',attempts=0,next_attempt=now() where publication_id=current_setting('bito.fresh_test_publication')::uuid and revision=3;
update bito_portal_private.settings set enabled=true,external_issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1' where singleton;
set local role portal_ci_fresh_brochure_worker;
do $worker$
declare p uuid:=current_setting('bito.fresh_test_publication')::uuid; claimed record; fingerprint text; pdf bytea:=convert_to('%PDF-synthetic-worker','UTF8');
begin
 select * into strict claimed from bito_portal_private.runtime_claim_brochure_job();
 if claimed.id is distinct from p or claimed.revision is distinct from 3 or claimed.lease is null then raise exception 'Wrong brochure claim';end if;
 if exists(select 1 from bito_portal_private.runtime_claim_brochure_job()) then raise exception 'Duplicate active claim';end if;
 fingerprint:=bito_portal_private.runtime_brochure_input(p,3)->>'fingerprint';
 if fingerprint is null or bito_portal_private.runtime_brochure_input(p,2) is not null then raise exception 'Brochure release gate failed';end if;
 if bito_portal_private.runtime_store_brochure(p,3,claimed.lease,repeat('0',64),pdf) or bito_portal_private.runtime_store_brochure(p,3,claimed.lease,fingerprint,convert_to('not-pdf','UTF8')) then raise exception 'Invalid artifact accepted';end if;
 if bito_portal_private.runtime_store_brochure(p,3,gen_random_uuid(),fingerprint,pdf) or bito_portal_private.runtime_store_brochure(p,3,null,fingerprint,pdf) then raise exception 'Unleased artifact accepted';end if;
 if not bito_portal_private.runtime_store_brochure(p,3,claimed.lease,fingerprint,pdf) or bito_portal_private.runtime_store_brochure(p,3,claimed.lease,fingerprint,pdf) then raise exception 'Brochure store or duplicate failed';end if;
 if bito_portal_private.runtime_finish_brochure_job(p,3,gen_random_uuid()) is distinct from 'verouderd' or bito_portal_private.runtime_finish_brochure_job(p,3,claimed.lease) is distinct from 'gereed' then raise exception 'Lease verification failed';end if;
 if has_table_privilege(current_user,'bito_portal_private.accounts','SELECT') or has_any_column_privilege(current_user,'bito_portal_private.released_brochures','INSERT') or has_function_privilege(current_user,'bito_portal_private.runtime_v1_action(text,text,text,jsonb)','EXECUTE') then raise exception 'Worker has direct data or commercial rights';end if;
end $worker$;
reset role;
update bito_portal_private.settings set enabled=false,external_issuer=null where singleton;
set local role portal_ci_fresh_brochure_worker;
do $disabled$ begin
 if bito_portal_private.runtime_brochure_input(current_setting('bito.fresh_test_publication')::uuid,3) is not null then raise exception 'Disabled brochure worker retained access';end if;
end $disabled$;
reset role;
select 'PASS: fresh restricted brochure worker, lease, artifact, duplicate and disabled gates' as result;
