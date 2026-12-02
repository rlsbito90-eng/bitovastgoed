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
-- Narrow additional reads for the new source contract, in this rollback only.
grant select(bedrijfsnaam) on public.relaties to portal_ci_publication_executor,portal_ci_mandate_executor;
grant select(naam) on public.relatie_contactpersonen to portal_ci_mandate_executor;
grant select(email) on public.relatie_contactpersonen to portal_ci_publication_executor;
grant select(identity_issuer,identity_subject) on bito_portal_private.accounts to portal_ci_publication_executor;
grant execute on function bito_portal_private.runtime_live_access(text,text,text) to portal_ci_publication_executor;
-- Internal object history needs read-only evidence and the pinned version.
grant select(id,version_id,terms_hash,relation_id,contact_id,party_snapshot,contact_snapshot,accepted_at,authority_attested) on bito_portal_private.terms_evidence to portal_ci_publication_executor;
grant select(id,kind,object_id,version_no,terms_hash,terms) on bito_portal_private.terms_versions to portal_ci_publication_executor;
grant select(publication_id,revision,object_nda_version,buyer_fee_version) on bito_portal_private.terms_release_pins to portal_ci_publication_executor;
grant select(evidence_id) on bito_portal_private.terms_evidence_withdrawals to portal_ci_publication_executor;
create policy candidate_history_evidence on bito_portal_private.terms_evidence for select to portal_ci_publication_executor using(true);
create policy candidate_history_versions on bito_portal_private.terms_versions for select to portal_ci_publication_executor using(true);
create policy candidate_history_pins on bito_portal_private.terms_release_pins for select to portal_ci_publication_executor using(true);
create policy candidate_history_withdrawals on bito_portal_private.terms_evidence_withdrawals for select to portal_ci_publication_executor using(true);
-- CREATE OR REPLACE must preserve the tested owners and ACLs after these explicit grants.
create temporary table prior_gate_acl on commit drop as
select oid,proowner,proacl from pg_proc where pronamespace='bito_portal_private'::regnamespace and proname in ('eligible_offers_internal','runtime_offers','runtime_locked_offers','runtime_v1_offer_page','runtime_v1_locked_page','runtime_live_access','agreement_status','pin_release_agreements','runtime_inbox_contacts','runtime_approve_onboarding','reusable_onboarding_binding','runtime_platform_nda','runtime_own_receipts','runtime_activities','runtime_contact_control','runtime_contact_control_read','runtime_approve_verified_source','runtime_reactivate_verified_source','runtime_reactivate_onboarding','runtime_reactivation_identity','runtime_inbox_rows','runtime_inbox_transition','runtime_request_onboarding_correction','runtime_onboarding_nda','runtime_onboarding_review_identity','runtime_registreer','invite_contact_valid','runtime_mandate_invites','runtime_internal_publication','runtime_agreement_history','configure_agreement_policy','agreement_terms','accept_agreement');
\ir ../migration-candidates/06-versioned-gates.sql
\ir ../migration-candidates/06-account-issuer.sql
\ir ../migration-candidates/06-crm-recipient-sources.sql
\ir ../migration-candidates/06-versioned-object-history.sql
\ir ../migration-candidates/06-retire-legacy-agreements.sql
do $test$
declare issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
 sub constant text:='synthetic-verified-source-http'; email constant text:='legal-source@example.invalid';
 obj constant uuid:='20000000-0000-4000-8000-000000000161';
 actor constant uuid:='00000000-0000-4000-8000-000000000001';
 p uuid; rev integer; nda jsonb; a uuid; ar integer; rel uuid; contact uuid; ctl jsonb; w jsonb; company text; accepted jsonb; proof uuid; hist jsonb; expected_version integer; cfg integer; old_rev integer; paused_revision integer; old_pin uuid; new_pin uuid;
 seller constant uuid:='30000000-0000-4000-8000-000000000181';
 seller_contact constant uuid:='40000000-0000-4000-8000-000000000181';
 seller_object constant uuid:='20000000-0000-4000-8000-000000000181';
begin
 if (select count(*) from prior_gate_acl)<>33 or exists(select 1 from prior_gate_acl a left join pg_proc n on n.oid=a.oid where n.oid is null or n.proowner is distinct from a.proowner or n.proacl is distinct from a.proacl) then raise exception 'Replacement changed owner or ACL';end if;
 if exists(select 1 from prior_gate_acl old join pg_proc n on n.oid=old.oid where position('test_issuer' in n.prosrc)>0) then raise exception 'Replaced function still depends on test issuer';end if;
 select id,revision,relatie_id,contactpersoon_id into strict a,ar,rel,contact from bito_portal_private.accounts where identity_issuer=issuer and identity_subject=sub;
 if not exists(select 1 from jsonb_array_elements(bito_portal_private.runtime_inbox_rows(actor,(select ac.id from bito_portal_private.accounts ac where ac.id<a order by ac.id desc limit 1))) x where x->>'id'=a::text) then raise exception 'Configured issuer account inbox missing';end if;
 ctl:=bito_portal_private.runtime_contact_control_read(actor,rel,contact);
 if (ctl->>'goedgekeurd')::integer<1 then raise exception 'Configured issuer contact scope missing';end if;
 -- Real CRM labels and membership, not old fixture flags, determine options.
 select bedrijfsnaam into strict company from public.relaties where id=rel;
 update public.relatie_contactpersonen set portal_ci_actief=false where id=contact;
 update public.relaties set label='Obsolete fixture name' where id=rel;
 w:=bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('actie','lezen','objectId',obj));
 if not exists(select 1 from jsonb_array_elements(w->'relatieOpties') x where x->>'id'=rel::text and x->>'label'=company) or not exists(select 1 from jsonb_array_elements(w->'accountOpties') x where x->>'id'=a::text) then raise exception 'Current eligible recipient missing';end if;
 -- Seller contacts need no investor account. Actual membership and names
 -- are mandatory; old fixture flags are intentionally false.
 insert into public.relaties(id,label,bedrijfsnaam) values(seller,'Obsolete seller','Synthetic seller BV');
 insert into public.objecten(id,label,status,portal_ci_beschikbaar,verkoper_relatie_id) values(seller_object,'Synthetic object','beschikbaar',false,seller);
 insert into public.relatie_contactpersonen(id,relatie_id,label,naam,email,portal_ci_actief) values(seller_contact,seller,'Obsolete contact','Synthetic seller contact','seller-source@example.invalid',false);
 if not bito_portal_private.invite_contact_valid(seller_object,seller,seller_contact,'seller-source@example.invalid') or bito_portal_private.invite_contact_valid(seller_object,seller,seller_contact,'wrong@example.invalid') or bito_portal_private.invite_contact_valid(seller_object,rel,seller_contact,'seller-source@example.invalid') then raise exception 'Seller authority source mismatch';end if;
 w:=bito_portal_private.runtime_mandate_invites(actor,jsonb_build_object('actie','lezen','objectId',seller_object),null);
 if not exists(select 1 from jsonb_array_elements(w->'contacten') x where x->>'id'=seller_contact::text and x->>'label'='Synthetic seller contact') then raise exception 'Seller contact label missing';end if;
 update public.relaties set soft_deleted_at=now() where id=seller;
 if bito_portal_private.invite_contact_valid(seller_object,seller,seller_contact,'seller-source@example.invalid') then raise exception 'Deleted seller remained eligible';end if;
 select id,released_revision into strict p,rev from bito_portal_private.publications where object_id=obj and status='gepubliceerd';
 if not bito_portal_private.runtime_live_access(issuer,sub,email) or not exists(select 1 from bito_portal_private.runtime_locked_offers(issuer,sub,null,p,1)) then raise exception 'Positive current locked offer missing';end if;
 nda:=bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','lezen','soort','object_nda','id',p,'revision',rev));
 accepted:=bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','bevestigen','soort','object_nda','id',p,'revision',rev,'versie',nda->>'versie','hash',nda->>'hash','bevoegd',true,'akkoord',true));
 if not exists(select 1 from bito_portal_private.runtime_offers(issuer,sub,null,p,1)) or bito_portal_private.runtime_v1_offer_detail(issuer,sub,email,p) is null then raise exception 'Current versioned acceptance failed';end if;
 proof:=(accepted->>'bewijs')::uuid;
 select v.version_no into strict expected_version from bito_portal_private.terms_evidence e join bito_portal_private.terms_versions v on v.id=e.version_id where e.id=proof;
 hist:=bito_portal_private.runtime_agreement_history(actor,jsonb_build_object('actie','historie','objectId',obj,'relatieId',rel,'cursor',null));
 if not exists(select 1 from jsonb_array_elements(hist->'items') x where x->>'bewijs'=proof::text and x->>'versieType'='voorwaarden' and (x->>'revision')::integer=expected_version and x->'actueleVersie'='true'::jsonb) then raise exception 'Versioned object history missing';end if;
 hist:=bito_portal_private.runtime_agreement_history(actor,jsonb_build_object('actie','bewijs','objectId',obj,'relatieId',rel,'bewijs',proof));
 if hist->'item'->>'hash' is distinct from nda->>'hash' or encode(sha256(convert_to(hist->'item'->>'tekst','UTF8')),'hex') is distinct from nda->>'hash' then raise exception 'History proof hash mismatch';end if;
 begin
  perform bito_portal_private.runtime_agreement_history(actor,jsonb_build_object('actie','bewijs','objectId',seller_object,'relatieId',rel,'bewijs',proof));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'object_scope_denied' then raise;end if;end;
 begin
  perform bito_portal_private.runtime_agreement_history(actor,jsonb_build_object('actie','bewijs','objectId',obj,'relatieId',seller,'bewijs',proof));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'object_scope_denied' then raise;end if;end;
 -- Legacy entry points refuse both read and write even for an eligible account.
 begin perform bito_portal_private.configure_agreement_policy(actor,p,rev,false,null,false,null,'{}');raise exception 'unexpected_success';exception when insufficient_privilege then if sqlerrm<>'legacy_agreement_retired' then raise;end if;end;
 begin perform bito_portal_private.agreement_terms(issuer,sub,p,rev,'nda');raise exception 'unexpected_success';exception when insufficient_privilege then if sqlerrm<>'legacy_agreement_retired' then raise;end if;end;
 begin perform bito_portal_private.accept_agreement(issuer,sub,p,rev,'nda',nda->>'hash',true);raise exception 'unexpected_success';exception when insufficient_privilege then if sqlerrm<>'legacy_agreement_retired' then raise;end if;end;
 -- Exercise the strict publication trigger with the legacy table names absent.
 -- This is a rollback-only name-removal test, not a destructive drop or a
 -- fresh installation: OID-based catalog dependencies are still present.
 old_rev:=rev;
 select object_nda_version into strict old_pin from bito_portal_private.terms_release_pins where publication_id=p and revision=rev;
 select revision into strict cfg from bito_portal_private.object_terms_configs where publication_id=p;
 alter table bito_portal_private.agreement_acceptances rename to candidate_hidden_legacy_acceptances;
 alter table bito_portal_private.agreement_policies rename to candidate_hidden_legacy_policies;
 if to_regclass('bito_portal_private.agreement_acceptances') is not null or to_regclass('bito_portal_private.agreement_policies') is not null then raise exception 'Legacy names still available';end if;
 w:=bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('actie','pauzeren','objectId',obj,'id',p,'expectedRevision',rev));
 paused_revision:=(w->'concept'->>'revision')::integer;
 w:=bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('actie','publiceren','objectId',obj,'id',p,'expectedRevision',paused_revision,'expectedConfigRevision',cfg));
 rev:=(w->'concept'->>'revision')::integer;
 select object_nda_version into strict new_pin from bito_portal_private.terms_release_pins where publication_id=p and revision=rev;
 if rev<=old_rev or new_pin is distinct from old_pin or w->'concept'->>'status' is distinct from 'gepubliceerd' or not bito_portal_private.exclusive_release_active(p,rev) or not exists(select 1 from bito_portal_private.object_terms_config_pins where publication_id=p and revision=rev) then raise exception 'Strict release trigger or unchanged terms pin failed';end if;
 if bito_portal_private.runtime_v1_offer_detail(issuer,sub,email,p) is null or not exists(select 1 from bito_portal_private.runtime_v1_offer_page(issuer,sub,email,null,25) x where x.item->>'id'=p::text) then raise exception 'Versioned offer not accessible after republication';end if;
 hist:=bito_portal_private.runtime_agreement_history(actor,jsonb_build_object('actie','bewijs','objectId',obj,'relatieId',rel,'bewijs',proof));
 if hist->'item'->'actueleVersie' is distinct from 'true'::jsonb or hist->'item'->>'hash' is distinct from nda->>'hash' then raise exception 'Original proof not linked to unchanged terms';end if;
 alter table bito_portal_private.candidate_hidden_legacy_policies rename to agreement_policies;
 alter table bito_portal_private.candidate_hidden_legacy_acceptances rename to agreement_acceptances;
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
 w:=bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('actie','lezen','objectId',obj));
 if exists(select 1 from jsonb_array_elements(w->'accountOpties') x where x->>'id'=a::text) then raise exception 'Suspended account remained selectable';end if;

end $test$;
-- Whole-catalog lexical check after the replacements, not just the edited
-- functions. Record legacy table references separately: no implicit removal.
do $remaining$
begin
 if exists(select 1 from pg_proc p where p.pronamespace='bito_portal_private'::regnamespace and p.prosrc ~ '\m(portal_ci_actief|portal_ci_beschikbaar|portal_ci_toestemming|portal_ci_object_id|portal_ci_plattegrond|portal_ci_vertrouwelijk|test_issuer)\M') then raise exception 'Unreconciled flagged fixture source remains';end if;
 if exists(select 1 from pg_proc p where p.pronamespace='bito_portal_private'::regnamespace and p.prosrc ~ '\m(agreement_policies|agreement_acceptances)\M') then raise exception 'Legacy agreement table reference remains in function body';end if;
end $remaining$;
\ir runtime-candidate-dependencies.sql
\pset tuples_only on
\pset format unaligned
\o portal-ci-artifacts/v1-release/runtime-candidate-review.json
select jsonb_pretty(jsonb_build_object('scope','rollback-only candidate catalog; not a production migration','replacementCount',(select count(*) from prior_gate_acl),'remainingFlaggedFixtureFunctions',(select count(*) from pg_proc p where p.pronamespace='bito_portal_private'::regnamespace and p.prosrc ~ '\m(portal_ci_actief|portal_ci_beschikbaar|portal_ci_toestemming|portal_ci_object_id|portal_ci_plattegrond|portal_ci_vertrouwelijk|test_issuer)\M'),'legacyAgreementReferences',coalesce((select jsonb_agg(p.oid::regprocedure::text order by p.oid::regprocedure::text) from pg_proc p where p.pronamespace='bito_portal_private'::regnamespace and p.prosrc ~ '\m(agreement_policies|agreement_acceptances)\M'),'[]'::jsonb),'releaseApproved',false));
\o
\pset tuples_only off
\pset format aligned
rollback;
select 'PASS: 33 reconciled functions, strict gates, configured issuer, actual CRM recipients and seller scope, preserved ACLs' as result;
