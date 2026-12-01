\set ON_ERROR_STOP on
begin;
do $test$
declare issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1'; sub constant text:='synthetic-legal-source'; admin constant uuid:='00000000-0000-4000-8000-000000000001'; employee constant uuid:='00000000-0000-4000-8000-000000000002'; rel constant uuid:='00000000-0000-4000-8000-000000000010'; email constant text:='legal-source@example.invalid';
 a uuid; w jsonb; reg jsonb; cmd jsonb; req jsonb; approved jsonb; party jsonb:='{"naam":"synthetic","adres":"Synthetic street 1 1234 AB Synthetic city","land":"Nederland","registratienummer":"12345678","vertegenwoordiger":"synthetic"}'; proof uuid;
begin
 a:=bito_portal_private.runtime_registreer(issuer,sub);
 update public.relaties set bedrijfsnaam='Synthetic BV' where id=rel;
 update public.relatie_contactpersonen set naam='Synthetic Contact' where id=rel;
 w:=bito_portal_private.runtime_inbox_contacts(admin,a,0,email);
 if not exists(select 1 from jsonb_array_elements(w) x where x->>'relatieId'=rel::text and x->>'contactpersoonId'=rel::text and x->>'label'='Synthetic BV — Synthetic Contact') then raise exception 'Inbox did not match current CRM names';end if;
 if bito_portal_private.runtime_inbox_contacts(admin,a,0,'invalid')<>'[]'::jsonb then raise exception 'Invalid email returned contact';end if;
 update public.relaties set soft_deleted_at=now() where id=rel;
 if bito_portal_private.runtime_inbox_contacts(admin,a,0,email)<>'[]'::jsonb then raise exception 'Deleted relation returned contact';end if;
 update public.relaties set bedrijfsnaam='synthetic',soft_deleted_at=null where id=rel;
 update public.relatie_contactpersonen set naam='synthetic' where id=rel;

 w:=bito_portal_private.runtime_onboarding_nda(issuer,sub,'{"actie":"lezen"}');
 reg:=bito_portal_private.runtime_onboarding_nda(issuer,sub,jsonb_build_object('actie','bevestigen','versie',w->>'versie','hash',w->>'hash','accountRevision',0,'partij',party,'bevoegd',true,'akkoord',true));
 cmd:=jsonb_build_object('accountId',a,'expectedRevision',0,'bewijs',reg->>'bewijs','relatieId',rel,'contactpersoonId',rel,'partij',party,'bevoegdheidGecontroleerd',true,'partijGecontroleerd',true,'referentie','Synthetic verified legal source');
 begin perform bito_portal_private.runtime_approve_verified_source(employee,cmd,email);raise exception 'unexpected_success';exception when insufficient_privilege then null;end;
 begin perform bito_portal_private.runtime_approve_verified_source(admin,cmd,null);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'applicant_identity_not_verified' then raise;end if;end;
 begin perform bito_portal_private.runtime_approve_verified_source(admin,cmd,'wrong@example.invalid');raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_party_conflict' then raise;end if;end;
 update public.relaties set kvk_nummer='99999999' where id=rel;
 begin perform bito_portal_private.runtime_approve_verified_source(admin,cmd,email);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_party_conflict' then raise;end if;end;
 update public.relaties set kvk_nummer='12345678',vestigingspostcode=null where id=rel;
 begin perform bito_portal_private.runtime_approve_verified_source(admin,cmd,email);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_party_conflict' then raise;end if;end;
 update public.relaties set vestigingspostcode='1234 AB' where id=rel;
 update public.relatie_contactpersonen set naam='Different person' where id=rel;
 begin perform bito_portal_private.runtime_approve_verified_source(admin,cmd,email);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_party_conflict' then raise;end if;end;
 update public.relatie_contactpersonen set naam='synthetic' where id=rel;
 if (select status from bito_portal_private.accounts where id=a)<>'in_beoordeling' or exists(select 1 from bito_portal_private.terms_evidence where account_id=a) then raise exception 'Failed source check created proof';end if;
 approved:=bito_portal_private.runtime_approve_verified_source(admin,cmd,email);proof:=(approved->>'akkoordbewijs')::uuid;
 if proof is null or approved->>'akkoordOp' is distinct from reg->>'datum' then raise exception 'Verified approval failed';end if;
 if not bito_portal_private.runtime_live_access(issuer,sub,email) then raise exception 'Approved live access denied';end if;
 update public.relaties set vestigingspostcode='' where id=rel;
 if bito_portal_private.runtime_live_access(issuer,sub,email) then raise exception 'Incomplete address accepted';end if;
 update public.relaties set vestigingspostcode='1234 AB' where id=rel;

 if bito_portal_private.runtime_live_access(issuer,sub,'wrong@example.invalid') or bito_portal_private.runtime_live_access(issuer,'unknown',email) or bito_portal_private.runtime_live_access('wrong',sub,email) then raise exception 'Incorrect live identity accepted';end if;
 update public.relaties set soft_deleted_at=now() where id=rel;
 if bito_portal_private.runtime_live_access(issuer,sub,email) then raise exception 'Deleted relation accepted';end if;
 update public.relaties set soft_deleted_at=null,kvk_nummer='99999999' where id=rel;
 if bito_portal_private.runtime_live_access(issuer,sub,email) then raise exception 'Changed legal party accepted';end if;
 update public.relaties set kvk_nummer='12345678' where id=rel;
 update public.relatie_contactpersonen set email='different@example.invalid' where id=rel;
 if bito_portal_private.runtime_live_access(issuer,sub,email) then raise exception 'Changed contact email accepted';end if;
 update public.relatie_contactpersonen set email='legal-source@example.invalid',portal_ci_actief=false where id=rel;
 if bito_portal_private.runtime_live_access(issuer,sub,email) then raise exception 'Inactive contact accepted';end if;
 update public.relatie_contactpersonen set portal_ci_actief=true where id=rel;
 if not bito_portal_private.runtime_live_access(issuer,sub,email) then raise exception 'Restored fixture access denied';end if;
 if has_function_privilege('authenticated','bito_portal_private.runtime_live_access(text,text,text)','EXECUTE') or has_table_privilege('portal_ci_live_access_worker','bito_portal_private.accounts','SELECT,INSERT,UPDATE,DELETE') or has_function_privilege('portal_ci_live_access_worker','bito_portal_private.runtime_registreer(text,text)','EXECUTE') then raise exception 'Live access privilege bypass';end if;
 perform bito_portal_private.runtime_inbox_transition(admin,a,1,'opschorten');
 if bito_portal_private.runtime_live_access(issuer,sub,email) then raise exception 'Suspended account accepted';end if;

 req:=jsonb_build_object('accountId',a,'expectedRevision',2,'registratiebewijs',reg->>'bewijs','akkoordbewijs',proof,'relatieId',rel,'contactpersoonId',rel,'partij',party,'ongewijzigdGecontroleerd',true,'referentie','Synthetic verified reactivation');
 update public.relatie_contactpersonen set email='changed@example.invalid' where id=rel;
 begin perform bito_portal_private.runtime_reactivate_verified_source(admin,req,email);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_party_conflict' then raise;end if;end;
 update public.relatie_contactpersonen set email='legal-source@example.invalid' where id=rel;
 w:=bito_portal_private.runtime_reactivate_verified_source(admin,req,email);
 if w->>'akkoordbewijs' is distinct from proof::text or w->>'revision' is distinct from '3' then raise exception 'Reactivation failed';end if;
 perform bito_portal_private.runtime_inbox_transition(admin,a,3,'opschorten');
 perform bito_portal_private.runtime_inbox_transition(admin,a,4,'herbeoordelen');
 w:=bito_portal_private.runtime_onboarding_nda(issuer,sub,'{"actie":"lezen"}');
 reg:=bito_portal_private.runtime_onboarding_nda(issuer,sub,jsonb_build_object('actie','bevestigen','versie',w->>'versie','hash',w->>'hash','accountRevision',5,'partij',party,'bevoegd',true,'akkoord',true));
 cmd:=cmd||jsonb_build_object('expectedRevision',5,'bewijs',reg->>'bewijs','vervangAkkoordbewijs',proof);
 begin perform bito_portal_private.runtime_approve_verified_source(admin,cmd||jsonb_build_object('relatieId',gen_random_uuid()),email);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_party_change_review_required' then raise;end if;end;
 w:=bito_portal_private.runtime_approve_verified_source(admin,cmd,email);
 if w->>'akkoordbewijs' is not distinct from proof::text or w->>'revision' is distinct from '6' then raise exception 'Verified replacement failed';end if;
 if has_function_privilege('portal_ci_onboarding_review_worker','bito_portal_private.runtime_approve_onboarding(uuid,jsonb,boolean)','EXECUTE') or has_function_privilege('portal_ci_onboarding_review_worker','bito_portal_private.runtime_reactivate_onboarding(uuid,jsonb,boolean)','EXECUTE') or has_function_privilege('authenticated','bito_portal_private.runtime_approve_verified_source(uuid,jsonb,text)','EXECUTE') or has_table_privilege('portal_ci_onboarding_review_worker','public.relaties','UPDATE') then raise exception 'Source-check bypass';end if;
end $test$;
rollback;
-- Independent CRM-shaped source contract; no legacy label or synthetic active flag.
-- Temporary tables are transaction-local and never replace the earlier fixtures.
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
create temp table realistic_relations (
 id uuid primary key, bedrijfsnaam text, kvk_nummer text,
 vestigingsadres text, vestigingspostcode text, vestigingsplaats text,
 vestigingsland text, soft_deleted_at timestamptz, handelsnamen text[] not null
) on commit drop;
create temp table realistic_contacts (
 id uuid primary key, relatie_id uuid not null references realistic_relations(id) on delete cascade,
 persoon_id uuid not null, naam text, email text, unique(relatie_id,persoon_id)
) on commit drop;
do $realistic$
declare r uuid:=gen_random_uuid(); r2 uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
begin
 insert into realistic_relations values
 (r,'Synthetic Legal BV','12345678','Example 1','1234 AB','Example','Nederland',null,array['Trade Alias']),
 (r2,'Other Legal BV','87654321','Example 2','1234 AB','Example','Nederland',null,array['Trade Alias']);
 insert into realistic_contacts values (c,r,p,'Synthetic Person','person@example.invalid'),(gen_random_uuid(),r2,p,'Synthetic Person','person@example.invalid');
 if (select count(*) from realistic_contacts where persoon_id=p)<>2 then raise exception 'Shared person fixture missing';end if;
 if (select count(*) from realistic_contacts x join realistic_relations y on y.id=x.relatie_id where lower(trim(x.email))='person@example.invalid' and y.soft_deleted_at is null)<>2 then raise exception 'Ambiguous identity fixture missing';end if;
 begin
  insert into realistic_contacts values(gen_random_uuid(),r,p,'Duplicate','other@example.invalid');
  raise exception 'Duplicate contact accepted';
 exception when unique_violation then null;end;
 update realistic_relations set soft_deleted_at=now() where id=r2;
 if (select count(*) from realistic_contacts x join realistic_relations y on y.id=x.relatie_id where lower(trim(x.email))='person@example.invalid' and y.soft_deleted_at is null)<>1 then raise exception 'Soft delete source fixture failed';end if;
 delete from realistic_relations where id=r;
 if exists(select 1 from realistic_contacts where id=c) then raise exception 'Cascade source fixture failed';end if;
 if not exists(select 1 from realistic_contacts where relatie_id=r2 and persoon_id=p) then raise exception 'Other relationship lost';end if;
end $realistic$;
rollback;
select 'PASS: locked CRM legal source, current verified email, no old approval bypass and stable proof on reactivation' as result;
