\set ON_ERROR_STOP on
-- Re-release only the synthetic acceptance object. Never rewrite historical
-- publication revisions to pretend an old consent identifier was verified.
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
do $test$
declare actor constant uuid:='00000000-0000-4000-8000-000000000001';
 obj constant uuid:='20000000-0000-4000-8000-000000000161';
 issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
 sub constant text:='synthetic-verified-source-http'; email constant text:='legal-source@example.invalid';
 p uuid; old_rev integer; old_consent uuid; actual_consent uuid; config_rev integer; rev integer; m uuid; w jsonb;
begin
 select id,released_revision,revision into strict p,old_rev,rev from bito_portal_private.publications where object_id=obj and status='gepubliceerd';
 select toestemming_versie into strict old_consent from bito_portal_private.publication_versions where publication_id=p and revision=old_rev;
 select revision into strict config_rev from bito_portal_private.object_terms_configs where publication_id=p;
 actual_consent:=bito_portal_private.current_publication_permission(obj);
 if actual_consent is null or actual_consent=old_consent then raise exception 'Expected a real permission distinct from the obsolete fixture marker';end if;
 if bito_portal_private.exclusive_release_active(p,old_rev) or bito_portal_private.runtime_brochure_input(p,old_rev) is not null or exists(select 1 from bito_portal_private.runtime_v1_locked_page(issuer,sub,email,null,25) x where x.id=p) then raise exception 'Legacy mismatched release was silently authorized';end if;
 w:=bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('actie','pauzeren','objectId',obj,'id',p,'expectedRevision',rev));
 rev:=(w->'concept'->>'revision')::integer;
 -- A stale draft cannot publish even when there is a valid current mandate.
 begin
  perform bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('actie','publiceren','objectId',obj,'id',p,'expectedRevision',rev,'expectedConfigRevision',config_rev));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'current_seller_consent_required' then raise;end if;end;
 if (select revision from bito_portal_private.publications where id=p)<>rev then raise exception 'Rejected release changed revision';end if;
 -- Prove the final flow does not rely on either artificial object field.
 update public.objecten set portal_ci_beschikbaar=false,portal_ci_toestemming=null where id=obj;
 w:=bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('actie','toestemming_koppelen','objectId',obj,'id',p,'expectedRevision',rev));
 if w->'concept'->>'verkoperToestemmingVersie' is distinct from actual_consent::text then raise exception 'Did not link exact seller permission';end if;
 rev:=(w->'concept'->>'revision')::integer;
 w:=bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('actie','publiceren','objectId',obj,'id',p,'expectedRevision',rev,'expectedConfigRevision',config_rev));
 rev:=(w->'concept'->>'revision')::integer;
 if w->'concept'->>'status' is distinct from 'gepubliceerd' or not bito_portal_private.exclusive_release_active(p,rev) or bito_portal_private.runtime_brochure_input(p,rev) is null then raise exception 'Reconciled release failed';end if;
 if not exists(select 1 from bito_portal_private.publication_versions v join bito_portal_private.exclusive_release_pins x on x.publication_id=v.publication_id and x.revision=v.revision join bito_portal_private.exclusive_mandates em on em.id=x.mandate_id where v.publication_id=p and v.revision=rev and v.toestemming_versie=actual_consent and em.permission_id=actual_consent) then raise exception 'Exact permission pin missing';end if;
 if (select toestemming_versie from bito_portal_private.publication_versions where publication_id=p and revision=old_rev) is distinct from old_consent then raise exception 'Historical release mutated';end if;
 if not exists(select 1 from bito_portal_private.runtime_v1_locked_page(issuer,sub,email,null,25) x where x.id=p and x.revision=rev) then raise exception 'New locked offer unavailable';end if;
 if has_function_privilege('authenticated','bito_portal_private.current_publication_permission(uuid)','EXECUTE') or has_function_privilege('portal_ci_v1_offer_reader','bito_portal_private.current_publication_permission(uuid)','EXECUTE') then raise exception 'Internal permission lookup exposed';end if;
end $test$;
commit;

-- Exercise revocation and object changes in a rollback transaction, leaving
-- the freshly reviewed synthetic release available for HTTP/Chromium.
begin;
do $negative$
declare actor constant uuid:='00000000-0000-4000-8000-000000000001';
 obj constant uuid:='20000000-0000-4000-8000-000000000161';
 issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
 sub constant text:='synthetic-verified-source-http'; email constant text:='legal-source@example.invalid';
 p uuid; rev integer; consent uuid; party uuid;
begin
 select id,released_revision into strict p,rev from bito_portal_private.publications where object_id=obj;
 select toestemming_versie into strict consent from bito_portal_private.publication_versions where publication_id=p and revision=rev;
 select party_id into strict party from bito_portal_private.seller_permissions where id=consent;
 update public.objecten set status='verkocht' where id=obj;
 if bito_portal_private.current_publication_permission(obj) is not null or bito_portal_private.exclusive_release_active(p,rev) or bito_portal_private.runtime_brochure_input(p,rev) is not null then raise exception 'Sold object retained release authority';end if;
 update public.objecten set status='beschikbaar' where id=obj;
 update public.objecten set eigenaar_relatie_id=null,verkoper_relatie_id=null,aanbieder_relatie_id=null where id=obj;
 if bito_portal_private.current_publication_permission(obj) is not null or bito_portal_private.exclusive_release_active(p,rev) then raise exception 'Unlinked seller retained authority';end if;
 update public.objecten set verkoper_relatie_id=party where id=obj;
 if not bito_portal_private.exclusive_release_active(p,rev) then raise exception 'Positive control before permission replacement failed';end if;
 perform bito_portal_private.register_seller_permission(actor,obj,consent,party,'overeenkomst','Synthetic replacement',now(),'besloten','regio',true,true,null,true);
 if bito_portal_private.current_publication_permission(obj) is not null or bito_portal_private.exclusive_release_active(p,rev) or bito_portal_private.runtime_brochure_input(p,rev) is not null or exists(select 1 from bito_portal_private.runtime_v1_locked_page(issuer,sub,email,null,25) x where x.id=p) then raise exception 'Replacement consent automatically authorized old mandate/release';end if;
end $negative$;
rollback;
select 'PASS: explicit permission binding, safe republish, historical preservation, seller replacement and actual object status; artificial object flags disabled' as result;
