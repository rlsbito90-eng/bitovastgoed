-- Disposable only. Internal transport is distinct from investor and worker ingress.
create role portal_ci_fresh_publication_executor nologin noinherit nobypassrls;
create role portal_ci_fresh_internal_ingress nologin noinherit nobypassrls;
grant usage on schema bito_portal_private to portal_ci_fresh_publication_executor,portal_ci_fresh_internal_ingress;
grant usage on schema public to portal_ci_fresh_publication_executor;
grant select(user_id,role) on public.user_roles to portal_ci_fresh_publication_executor;
grant select(id,status,is_archived,soft_deleted_at,eigenaar_relatie_id,verkoper_relatie_id,aanbieder_relatie_id) on public.objecten to portal_ci_fresh_publication_executor;
grant select(id,soft_deleted_at) on public.relaties to portal_ci_fresh_publication_executor;
grant select on bito_portal_private.publications,bito_portal_private.publication_drafts,bito_portal_private.publication_versions,bito_portal_private.seller_permissions,bito_portal_private.exclusive_mandates,bito_portal_private.media_drafts,bito_portal_private.prepared_media,bito_portal_private.prepared_media_source_bindings,bito_portal_private.brochure_jobs,bito_portal_private.object_terms_configs,bito_portal_private.object_terms_config_reviews,bito_portal_private.object_terms_config_pins,bito_portal_private.platform_document_activations,bito_portal_private.terms_versions,bito_portal_private.terms_version_withdrawals,bito_portal_private.terms_release_pins,bito_portal_private.object_fee_metadata to portal_ci_fresh_publication_executor;
grant select(id,object_id,storage_path,is_plattegrond,bestandsgrootte_bytes,updated_at) on public.object_fotos to portal_ci_fresh_publication_executor;
grant select(id,object_id,storage_path,documenttype,bestandsgrootte_bytes,created_at,vertrouwelijk,mime_type,bestandsnaam) on public.object_documenten to portal_ci_fresh_publication_executor;
grant insert(object_id),update(revision,status,released_revision) on bito_portal_private.publications to portal_ci_fresh_publication_executor;
grant insert(publication_id),update(niveau,inhoud,kenmerken,toestemming_versie,relaties,accounts) on bito_portal_private.publication_drafts to portal_ci_fresh_publication_executor;
grant insert on bito_portal_private.publication_versions,bito_portal_private.publication_relation_grants,bito_portal_private.publication_account_grants,bito_portal_private.publication_events,bito_portal_private.exclusive_release_pins,bito_portal_private.terms_release_pins,bito_portal_private.object_terms_config_pins,bito_portal_private.media_releases,bito_portal_private.brochure_jobs to portal_ci_fresh_publication_executor;
grant insert(kind,object_id,version_no,terms,terms_hash,issued_by) on bito_portal_private.terms_versions to portal_ci_fresh_publication_executor;
grant insert(terms_id,basis_points) on bito_portal_private.object_fee_metadata to portal_ci_fresh_publication_executor;
grant update(first_release_at,ends_at) on bito_portal_private.exclusive_mandates to portal_ci_fresh_publication_executor;
grant update(status,lease_token,lease_until) on bito_portal_private.brochure_jobs to portal_ci_fresh_publication_executor;
do $policies$
declare t text;
begin
 foreach t in array array['publications','publication_drafts','publication_versions','seller_permissions','exclusive_mandates','media_drafts','prepared_media','prepared_media_source_bindings','brochure_jobs','object_terms_configs','object_terms_config_reviews','object_terms_config_pins','platform_document_activations','terms_versions','terms_version_withdrawals','terms_release_pins','object_fee_metadata'] loop
  execute format('create policy fresh_publication_read on bito_portal_private.%I for select to portal_ci_fresh_publication_executor using(true)',t);
 end loop;
 foreach t in array array['objecten','relaties','object_fotos','object_documenten'] loop
  execute format('create policy fresh_publication_read on public.%I for select to portal_ci_fresh_publication_executor using(true)',t);
 end loop;
 foreach t in array array['publications','publication_drafts','publication_versions','publication_relation_grants','publication_account_grants','publication_events','exclusive_release_pins','terms_release_pins','object_terms_config_pins','media_releases','brochure_jobs','terms_versions','object_fee_metadata'] loop
  execute format('create policy fresh_publication_insert on bito_portal_private.%I for insert to portal_ci_fresh_publication_executor with check(true)',t);
 end loop;
 foreach t in array array['publications','publication_drafts','exclusive_mandates','brochure_jobs'] loop
  execute format('create policy fresh_publication_update on bito_portal_private.%I for update to portal_ci_fresh_publication_executor using(true) with check(true)',t);
 end loop;
end $policies$;
grant execute on function bito_portal_private.crm_object_available(uuid),bito_portal_private.current_publication_permission(uuid),bito_portal_private.seller_permission_allows(uuid,uuid,text,text,boolean,boolean),bito_portal_private.pin_reviewed_object_config(uuid,integer,uuid),bito_portal_private.assert_reviewed_config_revision(uuid,integer),bito_portal_private.issue_object_terms(uuid,uuid,text,text,uuid,integer),bito_portal_private.prepared_media_source_current(uuid,uuid,bytea),bito_portal_private.crm_media_source(uuid,text,uuid) to portal_ci_fresh_publication_executor;
grant execute on function bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[]) to portal_ci_fresh_publication_executor;
-- Only a verified internal actor can reach these wrappers. The raw actor
-- argument is not a substitute for JWT verification by the internal server.
create function bito_portal_private.runtime_v1_internal_publication_command(p_actor uuid,p_action text,p_id uuid,p_object uuid,p_revision integer,p_level text default null,p_content jsonb default null,p_expected_config integer default null,p_relations uuid[] default '{}',p_accounts uuid[] default '{}')
returns jsonb language plpgsql volatile set search_path='' as $entry$
declare consent uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_action='opslaan' then
  select bito_portal_private.current_publication_permission(object_id) into consent from bito_portal_private.publications where id=p_id and revision=p_revision;
 elsif p_action='publiceren' then
  -- Same row-first lock order as the commercial and legal runtime.
  perform 1 from bito_portal_private.publications where id=p_id and revision=p_revision for update;
  if not found then raise exception 'publication_revision_conflict';end if;
  perform pg_advisory_xact_lock(hashtextextended((select object_id::text from bito_portal_private.publications where id=p_id),739127));
  if p_expected_config is null then raise exception 'reviewed_config_required';end if;
  perform bito_portal_private.assert_reviewed_config_revision(p_id,p_expected_config);
 end if;
 return bito_portal_private.runtime_publication_command(p_actor,p_action,p_id,p_object,p_revision,p_level,p_content,consent,p_relations,p_accounts);
end $entry$;
revoke all on function bito_portal_private.runtime_v1_internal_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,integer,uuid[],uuid[]) from public,anon,authenticated,service_role;
grant create on schema bito_portal_private to portal_ci_fresh_publication_executor;
alter function bito_portal_private.runtime_v1_internal_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,integer,uuid[],uuid[]) owner to portal_ci_fresh_publication_executor;
alter function bito_portal_private.runtime_v1_internal_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,integer,uuid[],uuid[]) security definer;
alter function bito_portal_private.runtime_create_standard(uuid,uuid,jsonb,jsonb) owner to portal_ci_fresh_publication_executor;
alter function bito_portal_private.runtime_create_standard(uuid,uuid,jsonb,jsonb) security definer;
revoke create on schema bito_portal_private from portal_ci_fresh_publication_executor;
grant execute on function bito_portal_private.runtime_v1_internal_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,integer,uuid[],uuid[]),bito_portal_private.runtime_create_standard(uuid,uuid,jsonb,jsonb) to portal_ci_fresh_internal_ingress;
-- Additional synthetic object; no seller permission, review or mandate.
insert into public.objecten(id,label,status) values('00000000-0000-4000-8000-000000000013','Synthetic internal draft','beschikbaar');
-- Existing released fixture has current verified mandate and legal configuration.
insert into bito_portal_private.publication_drafts(publication_id) values(current_setting('bito.fresh_test_publication')::uuid) on conflict do nothing;
set local role portal_ci_fresh_internal_ingress;
do $test$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; outsider uuid:='00000000-0000-4000-8000-000000000003'; obj uuid:='00000000-0000-4000-8000-000000000013'; p uuid; result jsonb;
begin
 begin
  perform bito_portal_private.runtime_v1_internal_publication_command(outsider,'aanmaken',null,obj,0);
  raise exception 'unexpected_success';
 exception when insufficient_privilege then if sqlerrm<>'internal_actor_required' then raise;end if;end;
 result:=bito_portal_private.runtime_create_standard(actor,obj,'{"titel":"Synthetic draft","regio":"Synthetic","vastgoedtype":"wonen","samenvatting":"Synthetic"}','{"rendementsbasisBevestigd":false}');
 p:=(result->>'id')::uuid;
 if result->>'revision' is distinct from '2' or result->>'status' is distinct from 'concept' then raise exception 'Standard draft failed';end if;
 result:=bito_portal_private.runtime_v1_internal_publication_command(actor,'opslaan',p,null,2,'besloten','{"titel":"Revised draft"}');
 if result->>'revision' is distinct from '3' then raise exception 'Draft save failed';end if;
 begin
  perform bito_portal_private.runtime_v1_internal_publication_command(actor,'opslaan',p,null,2,'besloten','{}');
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'publication_revision_conflict' then raise;end if;end;
 begin
  perform bito_portal_private.runtime_v1_internal_publication_command(actor,'publiceren',p,null,3,null,null,1);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'reviewed_config_required' then raise;end if;end;
 if has_table_privilege(current_user,'bito_portal_private.publications','SELECT') or has_function_privilege(current_user,'bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[])','EXECUTE') or has_function_privilege(current_user,'bito_portal_private.runtime_v1_action(text,text,text,jsonb)','EXECUTE') then raise exception 'Internal ingress bypass';end if;
end $test$;
-- Positive controlled republication using the current legal configuration.
do $release$
declare p uuid:=current_setting('bito.fresh_test_publication')::uuid; actor uuid:='00000000-0000-4000-8000-000000000001'; result jsonb;
begin
 result:=bito_portal_private.runtime_v1_internal_publication_command(actor,'pauzeren',p,null,3);
 if result->>'status' is distinct from 'gepauzeerd' or result->>'revision' is distinct from '4' then raise exception 'Restricted pause failed';end if;
 result:=bito_portal_private.runtime_v1_internal_publication_command(actor,'opslaan',p,null,4,'besloten','{"titel":"Synthetic revised publication","regio":"Synthetic","vastgoedtype":"wonen","samenvatting":"Synthetic reviewed release"}');
 if result->>'revision' is distinct from '5' then raise exception 'Restricted release draft save failed';end if;
 begin
  perform bito_portal_private.runtime_v1_internal_publication_command(actor,'publiceren',p,null,5,null,null,1);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'publication_revision_conflict' then raise;end if;end;
 result:=bito_portal_private.runtime_v1_internal_publication_command(actor,'publiceren',p,null,5,null,null,2);
 if result->>'status' is distinct from 'gepubliceerd' or result->>'revision' is distinct from '6' then raise exception 'Restricted publication release failed';end if;
end $release$;
reset role;
do $release_audit$
declare p uuid:=current_setting('bito.fresh_test_publication')::uuid;
begin
 if not exists(select 1 from bito_portal_private.publications where id=p and status='gepubliceerd' and released_revision=6)
 or not exists(select 1 from bito_portal_private.brochure_jobs where publication_id=p and revision=6 and status='wachtrij')
 or exists(select 1 from bito_portal_private.media_releases where publication_id=p and revision=6)
 or not exists(select 1 from bito_portal_private.publication_events where publication_id=p and revision=6 and actie='publiceren')
 or not exists(select 1 from bito_portal_private.terms_release_pins n join bito_portal_private.terms_release_pins o on o.publication_id=n.publication_id and o.revision=3 and n.object_nda_version=o.object_nda_version and n.buyer_fee_version=o.buyer_fee_version where n.publication_id=p and n.revision=6)
 or not bito_portal_private.exclusive_release_active(p,6) then raise exception 'Restricted release audit, terms, mandate or queue missing';end if;
end $release_audit$;
do $boundary$
begin
 if exists(select 1 from bito_portal_private.publications where object_id='00000000-0000-4000-8000-000000000013' and (status<>'concept' or released_revision is not null or revision<>3)) then raise exception 'Failed command changed publication';end if;
 if has_function_privilege('portal_ci_fresh_ingress','bito_portal_private.runtime_v1_internal_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,integer,uuid[],uuid[])','EXECUTE') or has_any_column_privilege('portal_ci_fresh_publication_executor','bito_portal_private.seller_permissions','UPDATE') or has_any_column_privilege('portal_ci_fresh_publication_executor','public.biedingen','INSERT') then raise exception 'Internal publication role crossed boundary';end if;
end $boundary$;
select 'PASS: fresh internal publication ingress, draft, actor, revision and legal review boundaries' as result;
