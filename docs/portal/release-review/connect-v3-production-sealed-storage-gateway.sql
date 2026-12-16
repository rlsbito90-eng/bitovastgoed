-- SEALED production Storage bridge. Default rollback. No accounts, credentials,
-- object contents or existing CRM-user grants are changed. Only four read
-- dependencies gain exact leased-file scope; immutable false guards stay intact.
do $bridge$
declare mode constant text:=coalesce(nullif(current_setting('bito.v3_storage_bridge_mode',true),''),'rollback');
 status text; n bigint; before_policies int; ordinary_visible bigint; worker_visible bigint;
 proof_subject constant uuid:='de000000-0000-4000-8000-000000009301';
begin
 if mode not in ('rollback','install') or current_user<>'postgres' or session_user<>'postgres'
 or current_setting('bito.v3_target_project',true) is distinct from 'vyjocdlwfxrblusfngfq'
 or not exists(select 1 from seller_v3_review.pilot_control where singleton and staging_ref='vyjocdlwfxrblusfngfq' and not runtime_enabled)
 or not exists(select 1 from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass and conname='seller_v3_sealed_runtime' and convalidated)
 or (select count(*) from pg_policy where polname like 'bito_v3_operational_%')<>50
 or (select count(*) from pg_policy where polname like 'bito_v3_sealed_%')<>50
 or (select count(*) from pg_policy where polrelid='storage.objects'::regclass)<>14
 or exists(select 1 from pg_roles where rolname like 'bito_v3_%' and rolcanlogin)
 or exists(select 1 from seller_v3_review.storage_worker_identity) or exists(select 1 from seller_v3_review.storage_worker_jobs)
 or exists(select 1 from seller_v3_review.file_transfers)
 or exists(select 1 from auth.users where id=proof_subject)
 or has_schema_privilege('authenticated','seller_v3_review','USAGE')
 or not exists(select 1 from pg_roles where rolname='supabase_storage_admin' and rolcanlogin and not rolbypassrls)
 or to_regprocedure('seller_v3_review.storage_worker_gateway_job()') is not null
 or to_regprocedure('seller_v3_review.storage_worker_is_subject(uuid)') is not null
 then raise exception 'Storage bridge prerequisites failed';end if;
 begin
 create function seller_v3_review.storage_worker_is_subject(p_subject uuid) returns boolean language sql stable security definer set search_path='' as $fn$
  select exists(select 1 from seller_v3_review.storage_worker_identity i where i.singleton and i.subject=p_subject)
 $fn$;
 alter function seller_v3_review.storage_worker_is_subject(uuid) owner to bito_connect_v3_closed_owner;
 revoke all on function seller_v3_review.storage_worker_is_subject(uuid) from public,anon,authenticated,service_role;
 create function seller_v3_review.storage_worker_gateway_job() returns uuid language sql stable security definer set search_path='' as $fn$
  select w.file_id from seller_v3_review.storage_worker_jobs w
  join seller_v3_review.storage_worker_identity i on i.subject=w.subject and i.singleton and i.enabled
  where seller_v3_review.pilot_open() and session_user::text='supabase_storage_admin'
  and current_setting('role',true)='authenticated'
  and current_setting('storage.operation',true) in ('storage.object.upload','object.upload','storage.object.get_authenticated','object.get_authenticated','storage.object.get_authenticated_info','object.get_authenticated_info')
  and w.enabled and w.valid_until>statement_timestamp()
  and seller_v3_review.storage_worker_job('bito-objecten',w.path)=w.file_id
 $fn$;
 alter function seller_v3_review.storage_worker_gateway_job() owner to bito_connect_v3_closed_owner;
 revoke all on function seller_v3_review.storage_worker_gateway_job() from public,anon,authenticated,service_role;
 create or replace function seller_v3_review.storage_worker_allowed(p_bucket text,p_path text) returns boolean language plpgsql stable security definer set search_path='' as $fn$
 declare assigned uuid;
 begin
  if not seller_v3_review.pilot_open() then return false;end if;
  assigned:=seller_v3_review.storage_worker_gateway_job();
  if assigned is null or seller_v3_review.storage_worker_job(p_bucket,p_path) is distinct from assigned then return false;end if;
  return exists(select 1 from seller_v3_review.file_transfers t join seller_v3_review.intake_files i on i.id=t.file_id
   where t.file_id=assigned and t.path=p_path and t.document_id is null and t.digest=i.digest and seller_v3_review.transfer_scope(t.file_id,t.object_id,t.actor));
 end $fn$;
 -- Only the policy-bound boolean helpers are executable by authenticated.
 -- No schema USAGE, table privileges or direct grant to an API-exposed schema.
 grant execute on function seller_v3_review.storage_worker_is_subject(uuid),seller_v3_review.storage_worker_allowed(text,text) to authenticated;
 if md5((select pg_get_expr(polqual,polrelid) from pg_policy where polrelid='public.objecten'::regclass and polname='bito_v3_operational_allow_select')) is distinct from 'a861586e3cfd4c76532470dfcdb235f6' then raise exception 'Existing operational policy changed';end if;
 alter policy bito_v3_operational_allow_select on public.objecten using (((( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'admin'::text) AS runtime_connection_check) OR (( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'seller'::text) AS runtime_connection_check) AND (EXISTS ( SELECT 1
   FROM (seller_v3_review.releases r
     JOIN seller_v3_review.accounts a ON ((a.id = r.account_id)))
  WHERE ((r.object_id = objecten.id) AND (r.revoked_at IS NULL) AND (a.status = 'approved'::text) AND (a.revision = r.account_revision))))) OR (( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'transfer'::text) AS runtime_connection_check) AND (EXISTS ( SELECT 1
   FROM seller_v3_review.file_transfers t
  WHERE ((t.object_id = objecten.id) AND (t.document_id IS NULL))))))) or (exists(select 1 from seller_v3_review.file_transfers t where t.file_id=(select seller_v3_review.storage_worker_gateway_job()) and t.document_id is null and t.object_id=objecten.id)));
 if md5((select pg_get_expr(polqual,polrelid) from pg_policy where polrelid='public.objecten'::regclass and polname='bito_v3_operational_guard_select')) is distinct from 'a861586e3cfd4c76532470dfcdb235f6' then raise exception 'Existing operational policy changed';end if;
 alter policy bito_v3_operational_guard_select on public.objecten using (((( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'admin'::text) AS runtime_connection_check) OR (( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'seller'::text) AS runtime_connection_check) AND (EXISTS ( SELECT 1
   FROM (seller_v3_review.releases r
     JOIN seller_v3_review.accounts a ON ((a.id = r.account_id)))
  WHERE ((r.object_id = objecten.id) AND (r.revoked_at IS NULL) AND (a.status = 'approved'::text) AND (a.revision = r.account_revision))))) OR (( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'transfer'::text) AS runtime_connection_check) AND (EXISTS ( SELECT 1
   FROM seller_v3_review.file_transfers t
  WHERE ((t.object_id = objecten.id) AND (t.document_id IS NULL))))))) or (exists(select 1 from seller_v3_review.file_transfers t where t.file_id=(select seller_v3_review.storage_worker_gateway_job()) and t.document_id is null and t.object_id=objecten.id)));
 if md5((select pg_get_expr(polqual,polrelid) from pg_policy where polrelid='public.relatie_contactpersonen'::regclass and polname='bito_v3_operational_allow_select')) is distinct from '1c16212f7fd151e76e232fa2e9796902' then raise exception 'Existing operational policy changed';end if;
 alter policy bito_v3_operational_allow_select on public.relatie_contactpersonen using (((( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'admin'::text) AS runtime_connection_check) OR (( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'seller'::text) AS runtime_connection_check) AND (EXISTS ( SELECT 1
   FROM seller_v3_review.accounts a
  WHERE ((a.status = 'approved'::text) AND (a.contact_id = relatie_contactpersonen.id) AND (a.relation_id = relatie_contactpersonen.relatie_id))))) OR (( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'transfer'::text) AS runtime_connection_check) AND (EXISTS ( SELECT 1
   FROM ((seller_v3_review.intakes i
     JOIN seller_v3_review.intake_files f ON ((f.intake_id = i.id)))
     JOIN seller_v3_review.file_transfers t ON ((t.file_id = f.id)))
  WHERE ((t.document_id IS NULL) AND (i.status = 'verwerkt'::text) AND (i.contact_id = relatie_contactpersonen.id) AND (i.relation_id = relatie_contactpersonen.relatie_id))))))) or (exists(select 1 from seller_v3_review.file_transfers t join seller_v3_review.intake_files f on f.id=t.file_id join seller_v3_review.intakes i on i.id=f.intake_id where t.file_id=(select seller_v3_review.storage_worker_gateway_job()) and t.document_id is null and i.status='verwerkt' and i.relation_id=relatie_contactpersonen.relatie_id and i.contact_id=relatie_contactpersonen.id)));
 if md5((select pg_get_expr(polqual,polrelid) from pg_policy where polrelid='public.relatie_contactpersonen'::regclass and polname='bito_v3_operational_guard_select')) is distinct from '1c16212f7fd151e76e232fa2e9796902' then raise exception 'Existing operational policy changed';end if;
 alter policy bito_v3_operational_guard_select on public.relatie_contactpersonen using (((( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'admin'::text) AS runtime_connection_check) OR (( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'seller'::text) AS runtime_connection_check) AND (EXISTS ( SELECT 1
   FROM seller_v3_review.accounts a
  WHERE ((a.status = 'approved'::text) AND (a.contact_id = relatie_contactpersonen.id) AND (a.relation_id = relatie_contactpersonen.relatie_id))))) OR (( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'transfer'::text) AS runtime_connection_check) AND (EXISTS ( SELECT 1
   FROM ((seller_v3_review.intakes i
     JOIN seller_v3_review.intake_files f ON ((f.intake_id = i.id)))
     JOIN seller_v3_review.file_transfers t ON ((t.file_id = f.id)))
  WHERE ((t.document_id IS NULL) AND (i.status = 'verwerkt'::text) AND (i.contact_id = relatie_contactpersonen.id) AND (i.relation_id = relatie_contactpersonen.relatie_id))))))) or (exists(select 1 from seller_v3_review.file_transfers t join seller_v3_review.intake_files f on f.id=t.file_id join seller_v3_review.intakes i on i.id=f.intake_id where t.file_id=(select seller_v3_review.storage_worker_gateway_job()) and t.document_id is null and i.status='verwerkt' and i.relation_id=relatie_contactpersonen.relatie_id and i.contact_id=relatie_contactpersonen.id)));
 if md5((select pg_get_expr(polqual,polrelid) from pg_policy where polrelid='public.relaties'::regclass and polname='bito_v3_operational_allow_select')) is distinct from 'd80574d7e79431b00c6fd4d4f1905071' then raise exception 'Existing operational policy changed';end if;
 alter policy bito_v3_operational_allow_select on public.relaties using (((( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'admin'::text) AS runtime_connection_check) OR (( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'seller'::text) AS runtime_connection_check) AND (EXISTS ( SELECT 1
   FROM seller_v3_review.accounts a
  WHERE ((a.status = 'approved'::text) AND (a.relation_id = relaties.id))))) OR (( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'transfer'::text) AS runtime_connection_check) AND (EXISTS ( SELECT 1
   FROM ((seller_v3_review.intakes i
     JOIN seller_v3_review.intake_files f ON ((f.intake_id = i.id)))
     JOIN seller_v3_review.file_transfers t ON ((t.file_id = f.id)))
  WHERE ((i.status = 'verwerkt'::text) AND (t.document_id IS NULL) AND (i.relation_id = relaties.id))))))) or (exists(select 1 from seller_v3_review.file_transfers t join seller_v3_review.intake_files f on f.id=t.file_id join seller_v3_review.intakes i on i.id=f.intake_id where t.file_id=(select seller_v3_review.storage_worker_gateway_job()) and t.document_id is null and i.status='verwerkt' and i.relation_id=relaties.id)));
 if md5((select pg_get_expr(polqual,polrelid) from pg_policy where polrelid='public.relaties'::regclass and polname='bito_v3_operational_guard_select')) is distinct from 'd80574d7e79431b00c6fd4d4f1905071' then raise exception 'Existing operational policy changed';end if;
 alter policy bito_v3_operational_guard_select on public.relaties using (((( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'admin'::text) AS runtime_connection_check) OR (( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'seller'::text) AS runtime_connection_check) AND (EXISTS ( SELECT 1
   FROM seller_v3_review.accounts a
  WHERE ((a.status = 'approved'::text) AND (a.relation_id = relaties.id))))) OR (( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'transfer'::text) AS runtime_connection_check) AND (EXISTS ( SELECT 1
   FROM ((seller_v3_review.intakes i
     JOIN seller_v3_review.intake_files f ON ((f.intake_id = i.id)))
     JOIN seller_v3_review.file_transfers t ON ((t.file_id = f.id)))
  WHERE ((i.status = 'verwerkt'::text) AND (t.document_id IS NULL) AND (i.relation_id = relaties.id))))))) or (exists(select 1 from seller_v3_review.file_transfers t join seller_v3_review.intake_files f on f.id=t.file_id join seller_v3_review.intakes i on i.id=f.intake_id where t.file_id=(select seller_v3_review.storage_worker_gateway_job()) and t.document_id is null and i.status='verwerkt' and i.relation_id=relaties.id)));
 if md5((select pg_get_expr(polqual,polrelid) from pg_policy where polrelid='public.user_roles'::regclass and polname='bito_v3_operational_allow_select')) is distinct from '2c968aba7a83ba9a9c73d2eb63625ab5' then raise exception 'Existing operational policy changed';end if;
 alter policy bito_v3_operational_allow_select on public.user_roles using ((((( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'admin'::text) AS runtime_connection_check) OR ( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'seller'::text) AS runtime_connection_check) OR ( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'transfer'::text) AS runtime_connection_check)) AND (role = 'admin'::app_role))) or (role='admin' and exists(select 1 from seller_v3_review.file_transfers t where t.file_id=(select seller_v3_review.storage_worker_gateway_job()) and t.document_id is null and t.actor=user_roles.user_id)));
 if md5((select pg_get_expr(polqual,polrelid) from pg_policy where polrelid='public.user_roles'::regclass and polname='bito_v3_operational_guard_select')) is distinct from '2c968aba7a83ba9a9c73d2eb63625ab5' then raise exception 'Existing operational policy changed';end if;
 alter policy bito_v3_operational_guard_select on public.user_roles using ((((( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'admin'::text) AS runtime_connection_check) OR ( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'seller'::text) AS runtime_connection_check) OR ( SELECT seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq'::text, 'transfer'::text) AS runtime_connection_check)) AND (role = 'admin'::app_role))) or (role='admin' and exists(select 1 from seller_v3_review.file_transfers t where t.file_id=(select seller_v3_review.storage_worker_gateway_job()) and t.document_id is null and t.actor=user_roles.user_id)));
 -- Other CRM identities retain their original permissive policies. The new
 -- restrictive fences apply only to the registered worker, even if disabled.
 create policy bito_v3_worker_read_allow on storage.objects for select to authenticated using (storage.allow_any_operation(array['object.get_authenticated','object.get_authenticated_info']) and seller_v3_review.storage_worker_allowed(bucket_id,name));
 create policy bito_v3_worker_read_guard on storage.objects as restrictive for select to authenticated using (not seller_v3_review.storage_worker_is_subject((select auth.uid())) or (storage.allow_any_operation(array['object.get_authenticated','object.get_authenticated_info']) and seller_v3_review.storage_worker_allowed(bucket_id,name)));
 create policy bito_v3_worker_upload_allow on storage.objects for insert to authenticated with check (storage.allow_only_operation('object.upload') and seller_v3_review.storage_worker_allowed(bucket_id,name));
 create policy bito_v3_worker_upload_guard on storage.objects as restrictive for insert to authenticated with check (not seller_v3_review.storage_worker_is_subject((select auth.uid())) or (storage.allow_only_operation('object.upload') and seller_v3_review.storage_worker_allowed(bucket_id,name)));
 create policy bito_v3_worker_update_guard on storage.objects as restrictive for update to authenticated using (not seller_v3_review.storage_worker_is_subject((select auth.uid()))) with check (not seller_v3_review.storage_worker_is_subject((select auth.uid())));
 create policy bito_v3_worker_delete_guard on storage.objects as restrictive for delete to authenticated using (not seller_v3_review.storage_worker_is_subject((select auth.uid())));
 if (select count(*) from pg_policy where polrelid='storage.objects'::regclass)<>20
 or (select count(*) from pg_policy where polname like 'bito_v3_worker_%')<>6
 or has_schema_privilege('authenticated','seller_v3_review','USAGE')
 or has_function_privilege('authenticated','seller_v3_review.storage_worker_gateway_job()','EXECUTE')
 or has_function_privilege('authenticated','seller_v3_review.storage_worker_job(text,text)','EXECUTE')
 or has_table_privilege('authenticated','seller_v3_review.storage_worker_jobs','SELECT,INSERT,UPDATE,DELETE')
 or has_table_privilege('authenticated','seller_v3_review.storage_worker_identity','SELECT,INSERT,UPDATE,DELETE')
 or seller_v3_review.storage_worker_gateway_job() is not null
 or seller_v3_review.storage_worker_allowed('bito-objecten','invalid') is distinct from false
 or seller_v3_review.storage_worker_is_subject(proof_subject)
 or seller_v3_review.pilot_open() then raise exception 'Storage bridge boundary validation failed';end if;
 -- Verify the policy functions work via stored expressions without granting
 -- schema USAGE. Only a rollback-local identity marker, never an Auth account.
 begin
  insert into seller_v3_review.storage_worker_identity(subject,enabled) values(proof_subject,false);
  if not seller_v3_review.storage_worker_is_subject(proof_subject) then raise exception 'Identity fence missing';end if;
  perform set_config('request.jwt.claim.sub',proof_subject::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',proof_subject,'role','authenticated')::text,true);
  perform set_config('storage.operation','object.get_authenticated',true);
  execute 'set local role authenticated';
  select count(*) into worker_visible from storage.objects;
  if worker_visible<>0 then raise exception 'Worker could see existing storage objects';end if;
  execute 'reset role';
  raise exception using errcode='PZ018',message='Rollback identity marker and local claim context';
 exception when sqlstate 'PZ018' then null;
 end;
 if exists(select 1 from seller_v3_review.storage_worker_identity) then raise exception 'Identity marker rollback failed';end if;
 if mode='rollback' then raise exception using errcode='PZ017',message='Intentional storage bridge rollback';end if;
 status:='SEALED_INSTALLED';
 exception when sqlstate 'PZ017' then status:='PASS_ROLLED_BACK';
 end;
 if mode='rollback' and (to_regprocedure('seller_v3_review.storage_worker_gateway_job()') is not null or exists(select 1 from pg_policy where polname like 'bito_v3_worker_%')) then raise exception 'Storage bridge rollback incomplete';end if;
 perform set_config('bito.v3_storage_bridge_result',jsonb_build_object('status',status,'storage_policies',6,'row_policy_amendments',8,'worker_visible',worker_visible,'runtime',false)::text,true);
end $bridge$;
select current_setting('bito.v3_storage_bridge_result',true) result;
