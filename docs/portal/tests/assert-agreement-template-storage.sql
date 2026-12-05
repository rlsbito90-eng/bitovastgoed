\set ON_ERROR_STOP on
begin;
do $assert_templates$
declare a constant uuid:='00000000-0000-4000-8000-000000000001';
 employee constant uuid:='00000000-0000-4000-8000-000000000002';
 external_actor constant uuid:='00000000-0000-4000-8000-000000000003';
 k constant text:='synthetic_platform_nda';
 save_cmd jsonb; review_cmd jsonb; approval_cmd jsonb; result jsonb; v1 uuid; v2 uuid; baseline integer;
begin
 select count(*) into baseline from bito_portal_private.terms_versions;
 save_cmd:=jsonb_build_object('actie','opslaan','key',k,'expectedRevision',0,'kind','platform_nda','language','nl','title','Synthetic template','text','Synthetic text');
 review_cmd:=jsonb_build_object('actie','beoordeling_registreren','key',k,'expectedRevision',1,'reviewer','Synthetic reviewer','reviewReference','Synthetic review reference');
 approval_cmd:=jsonb_build_object('actie','goedkeuren','key',k,'expectedRevision',1);
 begin perform bito_portal_private.runtime_template_admin(employee,save_cmd);raise exception 'unexpected_success';exception when insufficient_privilege then null;end;
 begin perform bito_portal_private.runtime_template_admin(external_actor,save_cmd);raise exception 'unexpected_success';exception when insufficient_privilege then null;end;
 result:=bito_portal_private.runtime_template_admin(a,save_cmd);
 if result->'concept'->>'revision' is distinct from '1' or result->>'beoordeeld' is distinct from 'false' or result->>'laatsteVersie' is not null then raise exception 'Draft creation incorrect';end if;
 begin perform bito_portal_private.runtime_template_admin(a,approval_cmd);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'template_review_required' then raise;end if;end;
 result:=bito_portal_private.runtime_template_admin(a,review_cmd);
 if result->>'beoordeeld' is distinct from 'true' or result->>'laatsteVersie' is not null then raise exception 'Review activated a template';end if;
 result:=bito_portal_private.runtime_template_admin(a,approval_cmd);v1:=(result->'laatsteVersie'->>'id')::uuid;
 if v1 is null or result->'laatsteVersie'->>'versie' is distinct from '1' or bito_portal_private.runtime_template_admin(a,approval_cmd) is distinct from result then raise exception 'Approval not idempotent';end if;
 begin perform bito_portal_private.runtime_template_admin(a,save_cmd);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'template_revision_conflict' then raise;end if;end;
 result:=bito_portal_private.runtime_template_admin(a,save_cmd||jsonb_build_object('expectedRevision',1,'text','Revised synthetic text'));
 if result->'concept'->>'revision' is distinct from '2' or result->>'beoordeeld' is distinct from 'false' or result->'laatsteVersie'->>'id' is distinct from v1::text then raise exception 'Draft change did not preserve prior approved version';end if;
 begin perform bito_portal_private.runtime_template_admin(a,approval_cmd||jsonb_build_object('expectedRevision',2));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'template_review_required' then raise;end if;end;
 perform bito_portal_private.runtime_template_admin(a,review_cmd||jsonb_build_object('expectedRevision',2));
 result:=bito_portal_private.runtime_template_admin(a,approval_cmd||jsonb_build_object('expectedRevision',2));v2:=(result->'laatsteVersie'->>'id')::uuid;
 if v2 is null or v2=v1 or result->'laatsteVersie'->>'versie' is distinct from '2' then raise exception 'Second version not issued';end if;
 if not exists(select 1 from bito_portal_private.agreement_template_versions where id=v1 and body='Synthetic text') or (select count(*) from bito_portal_private.terms_versions)<>baseline then raise exception 'Historic version mutated or template activated';end if;
 if has_function_privilege('authenticated','bito_portal_private.runtime_template_admin(uuid,jsonb)','EXECUTE') or has_function_privilege('portal_ci_terms_worker','bito_portal_private.runtime_template_admin(uuid,jsonb)','EXECUTE') or has_table_privilege('portal_ci_template_writer','bito_portal_private.agreement_template_versions','SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('portal_ci_template_executor','bito_portal_private.agreement_template_versions','UPDATE,DELETE') then raise exception 'Template role boundary';end if;
end $assert_templates$;
rollback;
select 'PASS: internal template drafts, exact review, version history, role isolation and no implicit activation' as result;
