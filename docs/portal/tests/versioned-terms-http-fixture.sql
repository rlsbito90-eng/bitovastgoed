\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Fixture credentials only, no production or external DB login.
alter role portal_ci_terms_worker login password 'fixture_terms_only';
alter role portal_ci_receipt_internal_worker login password 'fixture_receipts_only';
do $fixture$
declare a constant uuid:='00000000-0000-4000-8000-000000000001'; k constant text:='platform_nda_nl'; w jsonb; d jsonb;
begin
 perform bito_portal_private.runtime_template_admin(a,jsonb_build_object('actie','opslaan','key',k,'expectedRevision',0,'kind','platform_nda','language','nl','title','Synthetic HTTP platform NDA','text','Synthetic HTTP platform terms'));
 perform bito_portal_private.runtime_template_admin(a,jsonb_build_object('actie','beoordeling_registreren','key',k,'expectedRevision',1,'reviewer','Synthetic reviewer','reviewReference','Synthetic CI only'));
 w:=bito_portal_private.runtime_template_admin(a,jsonb_build_object('actie','goedkeuren','key',k,'expectedRevision',1));
 d:=bito_portal_private.runtime_document_release(a,k,1,(w->'laatsteVersie'->>'id')::uuid,null);
 perform bito_portal_private.runtime_activate_platform_document(a,(d->>'id')::uuid,null,d->>'hash');
end $fixture$;
commit;
