\set ON_ERROR_STOP on
begin;
do $assert_release$
declare a constant uuid:='00000000-0000-4000-8000-000000000001';
 k constant text:='synthetic_document_numbering';
 save_cmd jsonb; review_cmd jsonb; result jsonb; s1 uuid; s2 uuid; s3 uuid; release1 uuid; release2 uuid; baseline integer;
begin
 select count(*) into baseline from bito_portal_private.terms_versions;
 save_cmd:=jsonb_build_object('actie','opslaan','key',k,'expectedRevision',0,'kind','platform_nda','language','nl','title','Synthetic document','text','Draft A');
 review_cmd:=jsonb_build_object('actie','beoordeling_registreren','key',k,'expectedRevision',1,'reviewer','Synthetic reviewer','reviewReference','Synthetic review');
 perform bito_portal_private.runtime_template_admin(a,save_cmd);
 perform bito_portal_private.runtime_template_admin(a,review_cmd);
 result:=bito_portal_private.runtime_template_admin(a,jsonb_build_object('actie','goedkeuren','key',k,'expectedRevision',1));s1:=(result->'laatsteVersie'->>'id')::uuid;
 perform bito_portal_private.runtime_template_admin(a,save_cmd||jsonb_build_object('expectedRevision',1,'text','Draft B'));
 perform bito_portal_private.runtime_template_admin(a,review_cmd||jsonb_build_object('expectedRevision',2));
 result:=bito_portal_private.runtime_template_admin(a,jsonb_build_object('actie','goedkeuren','key',k,'expectedRevision',2));s2:=(result->'laatsteVersie'->>'id')::uuid;
 if exists(select 1 from bito_portal_private.agreement_document_releases where template_key=k) then raise exception 'Implicit official release';end if;
 begin perform bito_portal_private.runtime_document_release(a,k,2,s1,null);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'approved_snapshot_required' then raise;end if;end;
 result:=bito_portal_private.runtime_document_release(a,k,2,s2,null);release1:=(result->>'id')::uuid;
 if result->>'versie' is distinct from '1' or release1 is null or bito_portal_private.runtime_document_release(a,k,2,s2,null) is distinct from result then raise exception 'First release not version one or not idempotent';end if;
 perform bito_portal_private.runtime_template_admin(a,save_cmd||jsonb_build_object('expectedRevision',2,'text','Draft C'));
 begin perform bito_portal_private.runtime_document_release(a,k,3,s2,release1);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'approved_snapshot_required' then raise;end if;end;
 perform bito_portal_private.runtime_template_admin(a,review_cmd||jsonb_build_object('expectedRevision',3));
 result:=bito_portal_private.runtime_template_admin(a,jsonb_build_object('actie','goedkeuren','key',k,'expectedRevision',3));s3:=(result->'laatsteVersie'->>'id')::uuid;
 begin perform bito_portal_private.runtime_document_release(a,k,3,s3,null);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'document_release_conflict' then raise;end if;end;
 result:=bito_portal_private.runtime_document_release(a,k,3,s3,release1);release2:=(result->>'id')::uuid;
 if release2 is null or release2=release1 or result->>'versie' is distinct from '2' then raise exception 'Second official release incorrect';end if;
 if not exists(select 1 from bito_portal_private.agreement_document_releases where id=release1 and snapshot_id=s2 and official_version=1) or (select count(*) from bito_portal_private.terms_versions)<>baseline then raise exception 'History changed or investor terms activated';end if;
 if has_function_privilege('authenticated','bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid)','EXECUTE') or has_function_privilege('portal_ci_terms_worker','bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid)','EXECUTE') or has_table_privilege('portal_ci_template_executor','bito_portal_private.agreement_document_releases','UPDATE,DELETE') then raise exception 'Release role boundary';end if;
end $assert_release$;
rollback;
select 'PASS: first official document version one after multiple approvals, explicit subsequent release, history and no investor activation' as result;
