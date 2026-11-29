\set ON_ERROR_STOP on
begin;
do $test$
declare a constant uuid:='00000000-0000-4000-8000-000000000001';
 k constant text:='platform_nda_nl'; s uuid; d uuid; v uuid; v2 uuid; h text; result jsonb; old_proof uuid;
 save jsonb; review jsonb;
begin
 save:=jsonb_build_object('actie','opslaan','key',k,'expectedRevision',0,'kind','platform_nda','language','nl','title','Synthetic NDA','text','Synthetic draft');
 review:=jsonb_build_object('actie','beoordeling_registreren','key',k,'expectedRevision',1,'reviewer','Synthetic reviewer','reviewReference','Synthetic review');
 perform bito_portal_private.runtime_template_admin(a,save);
 perform bito_portal_private.runtime_template_admin(a,review);
 result:=bito_portal_private.runtime_template_admin(a,jsonb_build_object('actie','goedkeuren','key',k,'expectedRevision',1));
 s:=(result->'laatsteVersie'->>'id')::uuid;
 begin perform bito_portal_private.runtime_activate_platform_document(a,s,null,result->'laatsteVersie'->>'hash');raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'document_release_conflict' then raise;end if;end;
 perform bito_portal_private.runtime_template_admin(a,save||jsonb_build_object('expectedRevision',1,'text','Synthetic official version one'));
 perform bito_portal_private.runtime_template_admin(a,review||jsonb_build_object('expectedRevision',2));
 result:=bito_portal_private.runtime_template_admin(a,jsonb_build_object('actie','goedkeuren','key',k,'expectedRevision',2));
 s:=(result->'laatsteVersie'->>'id')::uuid;
 result:=bito_portal_private.runtime_document_release(a,k,2,s,null);d:=(result->>'id')::uuid;h:=result->>'hash';
 if result->>'versie' is distinct from '1' or exists(select 1 from bito_portal_private.terms_versions where kind='platform_nda') then raise exception 'Implicit activation or wrong version';end if;
 begin perform bito_portal_private.runtime_activate_platform_document(a,d,null,repeat('0',64));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'approved_snapshot_required' then raise;end if;end;
 result:=bito_portal_private.runtime_activate_platform_document(a,d,null,h);v:=(result->>'voorwaardenId')::uuid;
 if result->>'versie' is distinct from '1' or bito_portal_private.runtime_activate_platform_document(a,d,null,h) is distinct from result then raise exception 'First activation incorrect';end if;
 result:=bito_portal_private.runtime_platform_nda('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved',jsonb_build_object('actie','bevestigen','versie',v,'hash',h,'bevoegd',true,'akkoord',true));old_proof:=(result->>'bewijs')::uuid;
 perform bito_portal_private.runtime_template_admin(a,save||jsonb_build_object('expectedRevision',2,'text','Synthetic official version two'));
 perform bito_portal_private.runtime_template_admin(a,review||jsonb_build_object('expectedRevision',3));
 result:=bito_portal_private.runtime_template_admin(a,jsonb_build_object('actie','goedkeuren','key',k,'expectedRevision',3));s:=(result->'laatsteVersie'->>'id')::uuid;
 result:=bito_portal_private.runtime_document_release(a,k,3,s,d);d:=(result->>'id')::uuid;h:=result->>'hash';
 begin perform bito_portal_private.runtime_activate_platform_document(a,d,null,h);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'activation_version_conflict' then raise;end if;end;
 result:=bito_portal_private.runtime_activate_platform_document(a,d,v,h);v2:=(result->>'voorwaardenId')::uuid;
 if result->>'versie' is distinct from '2' or v2=v or not exists(select 1 from bito_portal_private.terms_evidence where id=old_proof and version_id=v) then raise exception 'History changed';end if;
 if bito_portal_private.runtime_platform_nda('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved','{"actie":"lezen"}'::jsonb)->>'status' is distinct from 'akkoord_verplicht' then raise exception 'Old acceptance reused after changed text';end if;
 if has_function_privilege('authenticated','bito_portal_private.runtime_activate_platform_document(uuid,uuid,uuid,text)','EXECUTE') then raise exception 'Activation exposed';end if;
end $test$;
rollback;
select 'PASS: explicit reviewed official platform activation, first version one, changed NDA and preserved evidence' as result;
