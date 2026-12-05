\set ON_ERROR_STOP on
begin;
do $test$
declare a constant uuid:='00000000-0000-4000-8000-000000000001';
 obj constant uuid:='20000000-0000-4000-8000-000000000161';
 issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';sub constant text:='http-approved';
 p uuid; rev integer; party uuid; consent uuid; w jsonb; s jsonb; selection jsonb; cmd jsonb; config jsonb; nd uuid; fe uuid; nd2 uuid; fe2 uuid; v jsonb; proof uuid; k text; body text; kind text;
begin
 -- Synthetic official templates, not the legal draft files.
 foreach k in array array['object_nda_c01_nl','object_nda_c03_nl','buyer_fee_nl'] loop
  kind:=case when k='buyer_fee_nl' then 'buyer_fee' else 'object_nda_clause' end;
  body:=case k when 'buyer_fee_nl' then 'Synthetic fee {{fee_percentage}}% ex btw' when 'object_nda_c03_nl' then 'Synthetic restricted documents: {{waarde}}' else 'Synthetic contact restriction' end;
  perform bito_portal_private.runtime_template_admin(a,jsonb_build_object('actie','opslaan','key',k,'expectedRevision',0,'kind',kind,'language','nl','title','Synthetic template','text',body));
  perform bito_portal_private.runtime_template_admin(a,jsonb_build_object('actie','beoordeling_registreren','key',k,'expectedRevision',1,'reviewer','Synthetic reviewer','reviewReference','Fixture only'));
  w:=bito_portal_private.runtime_template_admin(a,jsonb_build_object('actie','goedkeuren','key',k,'expectedRevision',1));
  perform bito_portal_private.runtime_document_release(a,k,1,(w->'laatsteVersie'->>'id')::uuid,null);
 end loop;
 select id,revision into strict p,rev from bito_portal_private.publications where object_id=obj;
 if not bito_portal_private.has_versioned_terms(p) or bito_portal_private.runtime_offer_detail(issuer,sub,p) is not null then raise exception 'Legacy fallback remained accessible after official platform activation';end if;
 select relatie_id into strict party from bito_portal_private.accounts where identity_subject=sub;
 update public.objecten set status='beschikbaar',verkoper_relatie_id=party where id=obj;
 consent:=bito_portal_private.register_seller_permission(a,obj,null,party,'overeenkomst','fixture permission',now(),'besloten','regio',true,true,null,true);
 w:=bito_portal_private.runtime_internal_publication(a,obj,jsonb_build_object('objectId',obj,'actie','pauzeren','id',p,'expectedRevision',rev));rev:=(w->'concept'->>'revision')::integer;
 perform bito_portal_private.register_exclusive_mandate(a,obj,null,consent,'publicatie',45,12,now(),null,'fixture mandate','','fixture proof',true);
 begin perform bito_portal_private.runtime_internal_publication(a,obj,jsonb_build_object('objectId',obj,'actie','publiceren','id',p,'expectedRevision',rev));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'reviewed_config_required' then raise;end if;end;
 selection:='{"clauses":[{"key":"c01"},{"key":"c03","value":"Synthetic annex"}],"fee":{"vereist":true,"percentageBp":200,"voor":["bod"]}}';
 cmd:=jsonb_build_object('actie','opslaan','publicationId',p,'objectId',obj,'expectedPublicationRevision',rev,'expectedConfigRevision',0,'selection',selection);
 begin perform bito_portal_private.runtime_object_config(a,cmd||jsonb_build_object('selection','{"clauses":[{"key":"c03"}],"fee":{"vereist":false}}'::jsonb));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'clause_parameter_required' then raise;end if;end;
 config:=bito_portal_private.runtime_object_config(a,cmd);
 if config->'config'->>'fee' is distinct from 'Synthetic fee 2,00% ex btw' or position('Synthetic annex' in config->'config'->>'nda')=0 then raise exception 'Composition incorrect';end if;
 begin perform bito_portal_private.runtime_internal_publication(a,obj,jsonb_build_object('objectId',obj,'actie','publiceren','id',p,'expectedRevision',rev,'expectedConfigRevision',1));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'reviewed_config_required' then raise;end if;end;
 s:=jsonb_build_object('actie','beoordelen','publicationId',p,'objectId',obj,'expectedPublicationRevision',rev,'expectedConfigRevision',1,'reviewer','Synthetic reviewer','reference','Exact assembled text');
 perform bito_portal_private.runtime_object_config(a,s);
 w:=bito_portal_private.runtime_internal_publication(a,obj,jsonb_build_object('objectId',obj,'actie','publiceren','id',p,'expectedRevision',rev,'expectedConfigRevision',1));rev:=(w->'concept'->>'revision')::integer;
 select object_nda_version,buyer_fee_version into strict nd,fe from bito_portal_private.terms_release_pins where publication_id=p and revision=rev;
 if nd is null or fe is null or bito_portal_private.agreement_status(issuer,sub,p,rev,'detail') is distinct from 'object_nda_verplicht' then raise exception 'NDA gate not pinned';end if;
 v:=bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','lezen','soort','object_nda','id',p,'revision',rev));
 v:=bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','bevestigen','soort','object_nda','id',p,'revision',rev,'versie',nd,'hash',v->>'hash','bevoegd',true,'akkoord',true));proof:=(v->>'bewijs')::uuid;
 if bito_portal_private.agreement_status(issuer,sub,p,rev,'interesse') is distinct from 'toegestaan' or bito_portal_private.agreement_status(issuer,sub,p,rev,'bod') is distinct from 'fee_verplicht' then raise exception 'Wrong independent fee action';end if;
 v:=bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','lezen','soort','buyer_fee','id',p,'revision',rev));
 if v->>'percentageBp' is distinct from '200' or v->>'nummer' is distinct from '1' then raise exception 'Fee display incorrect';end if;
 perform bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','bevestigen','soort','buyer_fee','id',p,'revision',rev,'versie',fe,'hash',v->>'hash','bevoegd',true,'akkoord',true));
 w:=bito_portal_private.runtime_internal_publication(a,obj,jsonb_build_object('objectId',obj,'actie','pauzeren','id',p,'expectedRevision',rev));rev:=(w->'concept'->>'revision')::integer;
 w:=bito_portal_private.runtime_internal_publication(a,obj,jsonb_build_object('objectId',obj,'actie','publiceren','id',p,'expectedRevision',rev,'expectedConfigRevision',1));rev:=(w->'concept'->>'revision')::integer;
 select object_nda_version,buyer_fee_version into strict nd2,fe2 from bito_portal_private.terms_release_pins where publication_id=p and revision=rev;
 if nd2 is distinct from nd or fe2 is distinct from fe or bito_portal_private.agreement_status(issuer,sub,p,rev,'bod') is distinct from 'toegestaan' then raise exception 'Unchanged republish required new agreements';end if;
 w:=bito_portal_private.runtime_internal_publication(a,obj,jsonb_build_object('objectId',obj,'actie','pauzeren','id',p,'expectedRevision',rev));rev:=(w->'concept'->>'revision')::integer;
 selection:=jsonb_set(selection,'{fee,percentageBp}','150');
 perform bito_portal_private.runtime_object_config(a,cmd||jsonb_build_object('expectedPublicationRevision',rev,'expectedConfigRevision',1,'selection',selection));
 perform bito_portal_private.runtime_object_config(a,s||jsonb_build_object('expectedPublicationRevision',rev,'expectedConfigRevision',2));
 begin perform bito_portal_private.runtime_internal_publication(a,obj,jsonb_build_object('objectId',obj,'actie','publiceren','id',p,'expectedRevision',rev,'expectedConfigRevision',1));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'publication_revision_conflict' then raise;end if;end;
 begin perform bito_portal_private.runtime_internal_publication(a,obj,jsonb_build_object('objectId',obj,'actie','publiceren','id',p,'expectedRevision',rev));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'publication_revision_conflict' then raise;end if;end;
 w:=bito_portal_private.runtime_internal_publication(a,obj,jsonb_build_object('objectId',obj,'actie','publiceren','id',p,'expectedRevision',rev,'expectedConfigRevision',2));rev:=(w->'concept'->>'revision')::integer;
 select object_nda_version,buyer_fee_version into strict nd2,fe2 from bito_portal_private.terms_release_pins where publication_id=p and revision=rev;
 if nd2 is distinct from nd or fe2=fe or bito_portal_private.agreement_status(issuer,sub,p,rev,'bod') is distinct from 'fee_verplicht' or not exists(select 1 from bito_portal_private.terms_evidence where id=proof) then raise exception 'Changed fee invalidated wrong agreement';end if;
 if (select basis_points from bito_portal_private.object_fee_metadata where terms_id=fe2)<>150 then raise exception 'Fee metadata not preserved';end if;
end $test$;
rollback;
select 'PASS: composed official object NDA and fee, exact review, atomic release, independent reuse and changed fee' as result;
