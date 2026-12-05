-- Isolated legal administration after all investor lifecycle tests.
-- The synthetic review reference is not real legal approval.
create role portal_ci_fresh_legal_admin_executor nologin noinherit nobypassrls;
create role portal_ci_fresh_legal_admin_ingress nologin noinherit nobypassrls;
grant usage on schema public,bito_portal_private to portal_ci_fresh_legal_admin_executor;
grant usage on schema bito_portal_private to portal_ci_fresh_legal_admin_ingress;
grant select(user_id,role) on public.user_roles to portal_ci_fresh_legal_admin_executor;
grant select,insert on bito_portal_private.agreement_template_drafts,bito_portal_private.agreement_template_reviews,bito_portal_private.agreement_template_versions,bito_portal_private.agreement_document_releases,bito_portal_private.platform_document_activations,bito_portal_private.object_terms_configs,bito_portal_private.object_terms_config_reviews to portal_ci_fresh_legal_admin_executor;
grant update(title,body,revision,edited_by,edited_at) on bito_portal_private.agreement_template_drafts to portal_ci_fresh_legal_admin_executor;
grant update(revision,selection,sources,nda_text,fee_text,fee_bps,fee_actions,edited_by,edited_at) on bito_portal_private.object_terms_configs to portal_ci_fresh_legal_admin_executor;
grant select on bito_portal_private.publications,bito_portal_private.terms_versions,bito_portal_private.terms_version_withdrawals to portal_ci_fresh_legal_admin_executor;
grant insert(kind,version_no,terms,terms_hash,issued_by) on bito_portal_private.terms_versions to portal_ci_fresh_legal_admin_executor;
do $policies$
declare t text;
begin
 foreach t in array array['agreement_template_drafts','agreement_template_reviews','agreement_template_versions','agreement_document_releases','platform_document_activations','object_terms_configs','object_terms_config_reviews','publications','terms_version_withdrawals'] loop
  execute format('create policy fresh_legal_admin_read on bito_portal_private.%I for select to portal_ci_fresh_legal_admin_executor using(true)',t);
 end loop;
 foreach t in array array['agreement_template_drafts','agreement_template_reviews','agreement_template_versions','agreement_document_releases','platform_document_activations','object_terms_configs','object_terms_config_reviews'] loop
  execute format('create policy fresh_legal_admin_insert on bito_portal_private.%I for insert to portal_ci_fresh_legal_admin_executor with check(true)',t);
 end loop;
 foreach t in array array['agreement_template_drafts','object_terms_configs'] loop
  execute format('create policy fresh_legal_admin_update on bito_portal_private.%I for update to portal_ci_fresh_legal_admin_executor using(true) with check(true)',t);
 end loop;
end $policies$;
create policy fresh_legal_admin_platform_read on bito_portal_private.terms_versions for select to portal_ci_fresh_legal_admin_executor using(kind='platform_nda');
create policy fresh_legal_admin_platform_insert on bito_portal_private.terms_versions for insert to portal_ci_fresh_legal_admin_executor with check(kind='platform_nda' and object_id is null);
grant execute on function bito_portal_private.compose_official_object_terms(jsonb) to portal_ci_fresh_legal_admin_executor;
grant create on schema bito_portal_private to portal_ci_fresh_legal_admin_executor;
do $owners$
declare f regprocedure;
begin
 foreach f in array array['bito_portal_private.runtime_template_admin(uuid,jsonb)'::regprocedure,'bito_portal_private.runtime_template_history(uuid,text)'::regprocedure,'bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid)'::regprocedure,'bito_portal_private.runtime_activate_platform_document(uuid,uuid,uuid,text)'::regprocedure,'bito_portal_private.runtime_platform_activation_status(uuid)'::regprocedure,'bito_portal_private.runtime_object_config(uuid,jsonb)'::regprocedure] loop
  execute format('alter function %s owner to portal_ci_fresh_legal_admin_executor',f);
  execute format('alter function %s security definer',f);
  execute format('grant execute on function %s to portal_ci_fresh_legal_admin_ingress',f);
 end loop;
end $owners$;
revoke create on schema bito_portal_private from portal_ci_fresh_legal_admin_executor;
select set_config('bito.fresh_config_publication',(select id::text from bito_portal_private.publications where object_id='00000000-0000-4000-8000-000000000013'),true);
set local role portal_ci_fresh_legal_admin_ingress;
do $legal$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; employee uuid:='00000000-0000-4000-8000-000000000002'; k text:='platform_nda_nl'; before_state jsonb; result jsonb; draft jsonb; snapshot uuid; release_id uuid; current_id uuid; hash text; p uuid:=current_setting('bito.fresh_config_publication')::uuid; obj uuid:='00000000-0000-4000-8000-000000000013'; cmd jsonb;
begin
 begin
  perform bito_portal_private.runtime_template_admin(employee,jsonb_build_object('actie','lezen','key',k));
  raise exception 'unexpected_success';
 exception when insufficient_privilege then if sqlerrm<>'internal_actor_required' then raise;end if;end;
 before_state:=bito_portal_private.runtime_platform_activation_status(actor);
 current_id:=(before_state->'current'->>'voorwaardenId')::uuid;
 draft:=bito_portal_private.runtime_template_admin(actor,jsonb_build_object('actie','lezen','key',k));
 result:=bito_portal_private.runtime_template_admin(actor,jsonb_build_object('actie','opslaan','key',k,'expectedRevision',(draft->'concept'->>'revision')::integer,'kind','platform_nda','language','nl','title','Synthetic review v2','text','Synthetic reviewed platform text v2'));
 if result->'concept'->>'revision' is distinct from '2' then raise exception 'Template edit failed';end if;
 begin
  perform bito_portal_private.runtime_template_admin(actor,jsonb_build_object('actie','goedkeuren','key',k,'expectedRevision',2));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'template_review_required' then raise;end if;end;
 perform bito_portal_private.runtime_template_admin(actor,jsonb_build_object('actie','beoordeling_registreren','key',k,'expectedRevision',2,'reviewer','Synthetic reviewer','reviewReference','Fixture only'));
 result:=bito_portal_private.runtime_template_admin(actor,jsonb_build_object('actie','goedkeuren','key',k,'expectedRevision',2));
 snapshot:=(result->'laatsteVersie'->>'id')::uuid;
 hash:=result->'laatsteVersie'->>'hash';
 result:=bito_portal_private.runtime_document_release(actor,k,2,snapshot,(before_state->'latest'->>'releaseId')::uuid);
 release_id:=(result->>'id')::uuid;
 if release_id is null or result->>'versie' is distinct from '2' or (bito_portal_private.runtime_platform_activation_status(actor)->'current'->>'voorwaardenId')::uuid is distinct from current_id then raise exception 'Official release implicitly activated';end if;
 begin
  perform bito_portal_private.runtime_activate_platform_document(actor,release_id,current_id,repeat('0',64));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'approved_snapshot_required' then raise;end if;end;
 result:=bito_portal_private.runtime_activate_platform_document(actor,release_id,current_id,hash);
 if result->>'versie' is distinct from '2' or result->>'voorwaardenId' is null or result->>'voorwaardenId'=current_id::text then raise exception 'Explicit activation failed';end if;
 if bito_portal_private.runtime_activate_platform_document(actor,release_id,current_id,hash)->>'voorwaardenId' is distinct from result->>'voorwaardenId' then raise exception 'Activation replay failed';end if;
 if jsonb_array_length(bito_portal_private.runtime_template_history(actor,k)->'items')<>2 then raise exception 'Template history lost';end if;
 cmd:=jsonb_build_object('actie','opslaan','publicationId',p,'objectId',obj,'expectedPublicationRevision',3,'expectedConfigRevision',0,'selection',jsonb_build_object('clauses',jsonb_build_array(jsonb_build_object('key','c01')),'fee',jsonb_build_object('vereist',true,'percentageBp',175,'voor',jsonb_build_array('bod'))));
 result:=bito_portal_private.runtime_object_config(actor,cmd);
 if result->'config'->>'revision' is distinct from '1' or result->'config'->>'reviewed' is distinct from 'false' then raise exception 'New config not draft';end if;
 result:=bito_portal_private.runtime_object_config(actor,jsonb_build_object('actie','beoordelen','publicationId',p,'objectId',obj,'expectedPublicationRevision',3,'expectedConfigRevision',1,'reviewer','Synthetic reviewer','reference','Fixture only'));
 if result->'config'->>'reviewed' is distinct from 'true' or result->'config'->>'fee' is distinct from 'Synthetic fee 1,75% ex btw' then raise exception 'Object fee review failed';end if;
 begin
  perform bito_portal_private.runtime_object_config(actor,cmd);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'publication_revision_conflict' then raise;end if;end;
 if has_table_privilege(current_user,'bito_portal_private.agreement_template_drafts','SELECT') or has_function_privilege(current_user,'bito_portal_private.runtime_v1_internal_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,integer,uuid[],uuid[])','EXECUTE') then raise exception 'Legal ingress bypass';end if;
end $legal$;
reset role;
do $audit$
begin
 if exists(select 1 from bito_portal_private.settings where enabled or external_issuer is not null) or exists(select 1 from bito_portal_private.publications where id=current_setting('bito.fresh_config_publication')::uuid and (status<>'concept' or released_revision is not null)) then raise exception 'Legal admin enabled portal or published draft';end if;
 if has_function_privilege('portal_ci_fresh_ingress','bito_portal_private.runtime_template_admin(uuid,jsonb)','EXECUTE') or has_any_column_privilege('portal_ci_fresh_legal_admin_executor','bito_portal_private.terms_evidence','INSERT') or has_any_column_privilege('portal_ci_fresh_legal_admin_executor','bito_portal_private.publications','UPDATE') then raise exception 'Legal role crossed boundaries';end if;
end $audit$;
select 'PASS: fresh legal admin review, official version, explicit platform activation and object configuration' as result;
