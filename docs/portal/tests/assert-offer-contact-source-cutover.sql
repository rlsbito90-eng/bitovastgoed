\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
do $test$
declare issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
 sub constant text:='synthetic-verified-source-http'; email constant text:='legal-source@example.invalid';
 obj constant uuid:='20000000-0000-4000-8000-000000000161';
 admin constant uuid:='00000000-0000-4000-8000-000000000001';
 p uuid; rev integer; rel uuid; c uuid; consent uuid; w jsonb;
begin
 select id,released_revision into strict p,rev from bito_portal_private.publications where object_id=obj and status='gepubliceerd';
 select relatie_id,contactpersoon_id into strict rel,c from bito_portal_private.accounts where identity_issuer=issuer and identity_subject=sub;
 select m.permission_id into strict consent from bito_portal_private.exclusive_release_pins x join bito_portal_private.exclusive_mandates m on m.id=x.mandate_id where x.publication_id=p and x.revision=rev;
 -- Deliberately contradict the obsolete fixture field. This must not be a
 -- source of authority for any of the reconciled investor functions.
 update public.relatie_contactpersonen set portal_ci_actief=false where id=c;
 if not bito_portal_private.contact_is_current(rel,c) or not bito_portal_private.runtime_live_access(issuer,sub,email) then raise exception 'Actual contact membership denied';end if;
 if bito_portal_private.contact_is_current(rel,gen_random_uuid()) or bito_portal_private.contact_is_current(gen_random_uuid(),c) then raise exception 'Invalid contact scope accepted';end if;
 if not exists(select 1 from bito_portal_private.runtime_v1_locked_page(issuer,sub,email,null,25) x where x.id=p and x.revision=rev) then raise exception 'Locked V1 discovery depends on artificial contact flag';end if;
 if bito_portal_private.runtime_platform_nda(issuer,sub,'{"actie":"lezen"}')->>'status' is distinct from 'geaccepteerd' then raise exception 'Platform consent access depends on artificial contact flag';end if;
 w:=bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','lezen','soort','object_nda','id',p,'revision',rev));
 if w->>'status' is distinct from 'akkoord_verplicht' then raise exception 'Object NDA gate unavailable';end if;
 perform bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','bevestigen','soort','object_nda','id',p,'revision',rev,'versie',w->>'versie','hash',w->>'hash','bevoegd',true,'akkoord',true));
 if not exists(select 1 from bito_portal_private.runtime_v1_offer_page(issuer,sub,email,null,25) x where x.item->>'id'=p::text) or bito_portal_private.runtime_v1_offer_detail(issuer,sub,email,p) is null then raise exception 'Authorized offer depends on artificial contact flag';end if;
 if jsonb_array_length(bito_portal_private.runtime_own_receipts(issuer,sub,null,null))<2 then raise exception 'Own proofs not available after source reconciliation';end if;
 -- Current real CRM status and existing seller permission remain mandatory.
 update public.objecten set status='verkocht' where id=obj;
 if bito_portal_private.runtime_v1_offer_detail(issuer,sub,email,p) is not null or exists(select 1 from bito_portal_private.runtime_v1_offer_page(issuer,sub,email,null,25) x where x.item->>'id'=p::text) then raise exception 'Sold object still accessible';end if;
 update public.objecten set status='beschikbaar',is_archived=true where id=obj;
 if bito_portal_private.runtime_v1_offer_detail(issuer,sub,email,p) is not null then raise exception 'Archived object still accessible';end if;
 update public.objecten set is_archived=false,soft_deleted_at=now() where id=obj;
 if bito_portal_private.runtime_v1_offer_detail(issuer,sub,email,p) is not null then raise exception 'Deleted object still accessible';end if;
 update public.objecten set soft_deleted_at=null where id=obj;
 if bito_portal_private.runtime_v1_offer_detail(issuer,sub,email,p) is null then raise exception 'Available fixture object not restored';end if;
 update bito_portal_private.seller_permissions set revoked_at=now(),revoked_by=admin,revoke_reason='Synthetic cutover permission withdrawal' where id=consent;
 if bito_portal_private.runtime_v1_offer_detail(issuer,sub,email,p) is not null or bito_portal_private.versioned_agreement_status(issuer,sub,p,rev,'bod') is distinct from 'geen_toegang' then raise exception 'Revoked seller permission retained access';end if;
 -- A deleted investor relation also denies the underlying gate.
 update public.relaties set soft_deleted_at=now() where id=rel;
 if bito_portal_private.contact_is_current(rel,c) or bito_portal_private.runtime_live_access(issuer,sub,email) then raise exception 'Deleted relation accepted';end if;
 if has_function_privilege('authenticated','bito_portal_private.contact_is_current(uuid,uuid)','EXECUTE') or has_function_privilege('portal_ci_v1_offer_reader','bito_portal_private.contact_is_current(uuid,uuid)','EXECUTE') then raise exception 'Contact membership oracle exposed to worker';end if;
end $test$;
rollback;
-- The following real HTTP and Chromium integration now runs with the obsolete
-- contact flag deliberately false. This is exclusively synthetic CI data.
update public.relatie_contactpersonen set portal_ci_actief=false
 where id=(select contactpersoon_id from bito_portal_private.accounts where identity_subject='synthetic-verified-source-http');
select 'PASS: offer and consent contact gates independent of artificial flag; actual object status and seller permission enforced' as result;
