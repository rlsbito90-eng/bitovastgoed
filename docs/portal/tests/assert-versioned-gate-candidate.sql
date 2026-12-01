\set ON_ERROR_STOP on
-- Run only against the completed disposable fixture. All changes roll back.
begin;
do $guard$
begin
 if current_database()<>'portal_ci' or not exists(select 1 from bito_portal_private.accounts where identity_subject='synthetic-verified-source-http') then raise exception 'Not disposable V1 fixture';end if;
end $guard$;
-- Bridge only for this rehearsal: the other historical functions still
-- reference the fixture issuer. Neither issuer setting is a live connection.
alter table bito_portal_private.settings add column external_issuer text;
update bito_portal_private.settings set external_issuer=test_issuer,test_issuer=null where singleton;
-- CREATE OR REPLACE must preserve the tested owners and ACLs.
create temporary table prior_gate_acl on commit drop as
select oid,proowner,proacl from pg_proc where pronamespace='bito_portal_private'::regnamespace and proname in ('eligible_offers_internal','runtime_offers','runtime_locked_offers','runtime_v1_offer_page','runtime_v1_locked_page','runtime_live_access','agreement_status','pin_release_agreements','runtime_inbox_contacts','runtime_approve_onboarding','reusable_onboarding_binding','runtime_platform_nda','runtime_own_receipts','runtime_activities','runtime_contact_control','runtime_contact_control_read','runtime_approve_verified_source','runtime_reactivate_verified_source','runtime_reactivate_onboarding','runtime_reactivation_identity','runtime_inbox_rows','runtime_inbox_transition','runtime_request_onboarding_correction','runtime_onboarding_nda','runtime_onboarding_review_identity','runtime_registreer');
\ir ../migration-candidates/06-versioned-gates.sql
\ir ../migration-candidates/06-account-issuer.sql
do $test$
declare issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
 sub constant text:='synthetic-verified-source-http'; email constant text:='legal-source@example.invalid';
 obj constant uuid:='20000000-0000-4000-8000-000000000161';
 actor constant uuid:='00000000-0000-4000-8000-000000000001';
 p uuid; rev integer; nda jsonb; a uuid; ar integer; rel uuid; contact uuid; ctl jsonb;
begin
 if (select count(*) from prior_gate_acl)<>26 or exists(select 1 from prior_gate_acl a left join pg_proc n on n.oid=a.oid where n.oid is null or n.proowner is distinct from a.proowner or n.proacl is distinct from a.proacl) then raise exception 'Replacement changed owner or ACL';end if;
 if exists(select 1 from prior_gate_acl old join pg_proc n on n.oid=old.oid where position('test_issuer' in n.prosrc)>0) then raise exception 'Replaced function still depends on test issuer';end if;
 select id,revision,relatie_id,contactpersoon_id into strict a,ar,rel,contact from bito_portal_private.accounts where identity_issuer=issuer and identity_subject=sub;
 if not exists(select 1 from jsonb_array_elements(bito_portal_private.runtime_inbox_rows(actor,(select ac.id from bito_portal_private.accounts ac where ac.id<a order by ac.id desc limit 1))) x where x->>'id'=a::text) then raise exception 'Configured issuer account inbox missing';end if;
 ctl:=bito_portal_private.runtime_contact_control_read(actor,rel,contact);
 if (ctl->>'goedgekeurd')::integer<1 then raise exception 'Configured issuer contact scope missing';end if;
 select id,released_revision into strict p,rev from bito_portal_private.publications where object_id=obj and status='gepubliceerd';
 if not bito_portal_private.runtime_live_access(issuer,sub,email) or not exists(select 1 from bito_portal_private.runtime_locked_offers(issuer,sub,null,p,1)) then raise exception 'Positive current locked offer missing';end if;
 nda:=bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','lezen','soort','object_nda','id',p,'revision',rev));
 perform bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','bevestigen','soort','object_nda','id',p,'revision',rev,'versie',nda->>'versie','hash',nda->>'hash','bevoegd',true,'akkoord',true));
 if not exists(select 1 from bito_portal_private.runtime_offers(issuer,sub,null,p,1)) or bito_portal_private.runtime_v1_offer_detail(issuer,sub,email,p) is null then raise exception 'Current versioned acceptance failed';end if;
 -- All rows are synthetic. Simulate a missing versioned pin alongside an old
 -- permissive policy. The complete transaction is rolled back, never applied
 -- to a real release or legal history.
 delete from bito_portal_private.object_terms_config_pins where publication_id=p;
 delete from bito_portal_private.terms_release_pins where publication_id=p;
 insert into bito_portal_private.agreement_policies(publication_id,revision,nda_required,nda_text,fee_required,fee_text,fee_actions,configured_by)
 values(p,rev,false,null,false,null,'{}',actor)
 on conflict(publication_id,revision) do update set nda_required=false,nda_text=null,fee_required=false,fee_text=null,fee_actions='{}';
 if not exists(select 1 from bito_portal_private.eligible_offers_internal(issuer,sub,null,p,1)) then raise exception 'Negative test lost underlying offer eligibility';end if;
 if bito_portal_private.agreement_status(issuer,sub,p,rev,'detail') is distinct from 'niet_ingesteld' or exists(select 1 from bito_portal_private.runtime_offers(issuer,sub,null,p,1)) or exists(select 1 from bito_portal_private.runtime_locked_offers(issuer,sub,null,p,1)) or bito_portal_private.runtime_v1_offer_detail(issuer,sub,email,p) is not null then raise exception 'Legacy policy allowed unpinned release';end if;
 update bito_portal_private.settings set external_issuer=null where singleton;
 if bito_portal_private.runtime_live_access(issuer,sub,email) or exists(select 1 from bito_portal_private.eligible_offers_internal(issuer,sub,null,p,1)) then raise exception 'Missing configured issuer did not fail closed';end if;
 update bito_portal_private.settings set external_issuer=issuer where singleton;
 if not bito_portal_private.runtime_live_access(issuer,sub,email) then raise exception 'Issuer restoration did not restore account access';end if;
 -- Contact restriction still suspends the approved account through the
 -- migrated inbox transition; a rollback restores the original fixture.
 perform bito_portal_private.runtime_contact_control(actor,rel,contact,(ctl->>'revision')::integer,true,'Synthetic candidate test');
 if exists(select 1 from bito_portal_private.accounts where id=a and status='goedgekeurd') or bito_portal_private.runtime_live_access(issuer,sub,email) then raise exception 'Migrated contact control failed to suspend access';end if;

end $test$;
rollback;
select 'PASS: 26 reconciled functions, strict versioned gates, configured issuer, contact restriction and preserved ACLs' as result;
