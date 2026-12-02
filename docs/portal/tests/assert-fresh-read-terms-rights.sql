-- Review-only, disposable rollback. Requires the tested commercial role setup.
-- Read and legal executors are separate NOLOGIN function owners. No provider
-- credentials, public RPC, operational grant or legal activation is created.
do $guard$ begin
 if current_database()<>'portal_ci' or to_regclass('bito_portal_private.terms_evidence') is null then raise exception 'Not a disposable fresh candidate';end if;
end $guard$;
create role portal_ci_fresh_read_executor nologin noinherit nobypassrls;
create role portal_ci_fresh_terms_executor nologin noinherit nobypassrls;
grant usage on schema public,bito_portal_private to portal_ci_fresh_read_executor,portal_ci_fresh_terms_executor;
grant select on bito_portal_private.accounts,bito_portal_private.settings,bito_portal_private.onboarding_nda_bindings,bito_portal_private.contact_access_events,bito_portal_private.publications,bito_portal_private.publication_versions,bito_portal_private.publication_relation_grants,bito_portal_private.publication_account_grants,bito_portal_private.exclusive_release_pins,bito_portal_private.exclusive_mandates,bito_portal_private.seller_permissions,bito_portal_private.terms_release_pins,bito_portal_private.terms_versions,bito_portal_private.terms_evidence,bito_portal_private.terms_version_withdrawals,bito_portal_private.terms_evidence_withdrawals to portal_ci_fresh_read_executor,portal_ci_fresh_terms_executor;
grant select(id,bedrijfsnaam,kvk_nummer,vestigingsadres,vestigingspostcode,vestigingsplaats,vestigingsland,soft_deleted_at) on public.relaties to portal_ci_fresh_read_executor,portal_ci_fresh_terms_executor;
grant select(id,relatie_id,naam,email) on public.relatie_contactpersonen to portal_ci_fresh_read_executor,portal_ci_fresh_terms_executor;
grant select(id,status,is_archived,soft_deleted_at,eigenaar_relatie_id,verkoper_relatie_id,aanbieder_relatie_id) on public.objecten to portal_ci_fresh_read_executor,portal_ci_fresh_terms_executor;
grant select on bito_portal_private.media_releases,bito_portal_private.prepared_media,bito_portal_private.prepared_media_source_bindings,bito_portal_private.released_brochures to portal_ci_fresh_read_executor;
grant select(id,object_id,storage_path,is_plattegrond,bestandsgrootte_bytes,updated_at) on public.object_fotos to portal_ci_fresh_read_executor;
grant select(id,object_id,storage_path,documenttype,bestandsgrootte_bytes,created_at,vertrouwelijk,mime_type,bestandsnaam) on public.object_documenten to portal_ci_fresh_read_executor;
grant select on bito_portal_private.object_fee_metadata to portal_ci_fresh_terms_executor;
grant insert(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,valid_until) on bito_portal_private.terms_evidence to portal_ci_fresh_terms_executor;
do $policies$
declare t text;
begin
 foreach t in array array['accounts','settings','onboarding_nda_bindings','contact_access_events','publications','publication_versions','publication_relation_grants','publication_account_grants','exclusive_release_pins','exclusive_mandates','seller_permissions','terms_release_pins','terms_versions','terms_evidence','terms_version_withdrawals','terms_evidence_withdrawals'] loop
  execute format('create policy fresh_external_read on bito_portal_private.%I for select to portal_ci_fresh_read_executor,portal_ci_fresh_terms_executor using(true)',t);
 end loop;
 foreach t in array array['relaties','relatie_contactpersonen','objecten'] loop
  execute format('create policy fresh_external_read on public.%I for select to portal_ci_fresh_read_executor,portal_ci_fresh_terms_executor using(true)',t);
 end loop;
 foreach t in array array['media_releases','prepared_media','prepared_media_source_bindings','released_brochures'] loop
  execute format('create policy fresh_artifact_read on bito_portal_private.%I for select to portal_ci_fresh_read_executor using(true)',t);
 end loop;
 foreach t in array array['object_fotos','object_documenten'] loop
  execute format('create policy fresh_artifact_read on public.%I for select to portal_ci_fresh_read_executor using(true)',t);
 end loop;
end $policies$;
create policy fresh_terms_fee_read on bito_portal_private.object_fee_metadata for select to portal_ci_fresh_terms_executor using(true);
create policy fresh_terms_evidence_insert on bito_portal_private.terms_evidence for insert to portal_ci_fresh_terms_executor with check(authority_attested);
grant execute on function bito_portal_private.runtime_live_access(text,text,text),bito_portal_private.normalize_legal_source(text),bito_portal_private.contact_is_current(uuid,uuid),bito_portal_private.contact_is_blocked(uuid,uuid),bito_portal_private.eligible_offers_internal(text,text,uuid,uuid,integer),bito_portal_private.exclusive_release_active(uuid,integer),bito_portal_private.crm_object_available(uuid),bito_portal_private.versioned_agreement_status(text,text,uuid,integer,text),bito_portal_private.current_object_terms(uuid,uuid,uuid,uuid) to portal_ci_fresh_read_executor,portal_ci_fresh_terms_executor;
grant execute on function bito_portal_private.runtime_offers(text,text,uuid,uuid,integer),bito_portal_private.runtime_media_manifest(text,text,uuid,integer),bito_portal_private.runtime_brochure(text,text,uuid,integer),bito_portal_private.runtime_media_bytes(text,text,uuid,integer,uuid),bito_portal_private.runtime_offer_detail(text,text,uuid),bito_portal_private.prepared_media_source_current(uuid,uuid,bytea),bito_portal_private.crm_media_source(uuid,text,uuid) to portal_ci_fresh_read_executor;
grant execute on function bito_portal_private.runtime_platform_nda(text,text,jsonb),bito_portal_private.runtime_object_terms(text,text,jsonb),bito_portal_private.lock_current_release(uuid,integer) to portal_ci_fresh_terms_executor;
-- Exact-email wrappers are the sole legal ingress, never the older helpers.
create function bito_portal_private.runtime_v1_terms(p_issuer text,p_subject text,p_email text,p_kind text,p_command jsonb)
returns jsonb language plpgsql volatile set search_path='' as $terms$
declare result jsonb;
begin
 if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'terms_not_available' using errcode='42501';end if;
 if p_kind='platform' then
  result:=bito_portal_private.runtime_platform_nda(p_issuer,p_subject,p_command);
 elsif p_kind='object' then
  result:=bito_portal_private.runtime_object_terms(p_issuer,p_subject,p_command);
 else raise exception 'invalid_command';end if;
 if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'terms_not_available' using errcode='42501';end if;
 return result;
end $terms$;
revoke all on function bito_portal_private.runtime_v1_terms(text,text,text,text,jsonb) from public,anon,authenticated,service_role;
grant create on schema bito_portal_private to portal_ci_fresh_read_executor,portal_ci_fresh_terms_executor;
do $owners$
declare f regprocedure;
begin
 foreach f in array array['bito_portal_private.runtime_v1_offer_page(text,text,text,uuid,integer)'::regprocedure,'bito_portal_private.runtime_v1_offer_detail(text,text,text,uuid)'::regprocedure,'bito_portal_private.runtime_v1_media(text,text,text,uuid,integer,uuid)'::regprocedure,'bito_portal_private.runtime_v1_brochure(text,text,text,uuid,integer)'::regprocedure] loop
  execute format('alter function %s owner to portal_ci_fresh_read_executor',f);
  execute format('alter function %s security definer',f);
  execute format('grant execute on function %s to portal_ci_fresh_ingress',f);
 end loop;
end $owners$;
alter function bito_portal_private.runtime_v1_terms(text,text,text,text,jsonb) owner to portal_ci_fresh_terms_executor;
alter function bito_portal_private.runtime_v1_terms(text,text,text,text,jsonb) security definer;
grant execute on function bito_portal_private.runtime_v1_terms(text,text,text,text,jsonb) to portal_ci_fresh_ingress;
revoke create on schema bito_portal_private from portal_ci_fresh_read_executor,portal_ci_fresh_terms_executor;
update bito_portal_private.settings set enabled=true,external_issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1' where singleton;
set local role portal_ci_fresh_ingress;
do $verify$
declare p uuid:=current_setting('bito.fresh_test_publication')::uuid; issuer text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1'; sub text:='fresh-guard-fixture'; mail text:='fresh@example.invalid'; result jsonb; replay jsonb; cmd jsonb;
begin
 if not exists(select 1 from bito_portal_private.runtime_v1_offer_page(issuer,sub,mail,null,25) x where x.item->>'id'=p::text) or bito_portal_private.runtime_v1_offer_detail(issuer,sub,mail,p) is null then raise exception 'Restricted offer read failed';end if;
 if bito_portal_private.runtime_v1_offer_detail(issuer,sub,'wrong@example.invalid',p) is not null or exists(select 1 from bito_portal_private.runtime_v1_offer_page(issuer,'wrong',mail,null,25)) then raise exception 'Restricted identity leaked offer';end if;
 if not exists(select 1 from bito_portal_private.runtime_v1_brochure(issuer,sub,mail,p,3)) or exists(select 1 from bito_portal_private.runtime_v1_brochure(issuer,sub,mail,p,2)) or exists(select 1 from bito_portal_private.runtime_v1_media(issuer,sub,mail,p,3,gen_random_uuid())) then raise exception 'Restricted file scope failed';end if;
 result:=bito_portal_private.runtime_v1_terms(issuer,sub,mail,'object',jsonb_build_object('actie','lezen','soort','buyer_fee','id',p,'revision',3));
 if result->>'status' is distinct from 'geaccepteerd' or result->>'percentageBp' is distinct from '150' then raise exception 'Restricted legal read failed';end if;
 cmd:=jsonb_build_object('actie','bevestigen','soort','buyer_fee','id',p,'revision',3,'versie',result->>'versie','hash',result->>'hash','bevoegd',true,'akkoord',true);
 replay:=bito_portal_private.runtime_v1_terms(issuer,sub,mail,'object',cmd);
 if result->>'bewijs' is null or replay->>'bewijs' is distinct from result->>'bewijs' then raise exception 'Restricted legal replay mismatch';end if;
 begin
  perform bito_portal_private.runtime_v1_terms(issuer,sub,'wrong@example.invalid','object',cmd);
  raise exception 'unexpected_success';
 exception when insufficient_privilege then if sqlerrm<>'terms_not_available' then raise;end if;end;
 if has_function_privilege(current_user,'bito_portal_private.runtime_object_terms(text,text,jsonb)','EXECUTE') or has_table_privilege(current_user,'bito_portal_private.prepared_media','SELECT') or has_any_column_privilege(current_user,'bito_portal_private.terms_evidence','INSERT') then raise exception 'Direct legal or media bypass';end if;
end $verify$;
reset role;
update bito_portal_private.settings set enabled=false,external_issuer=null where singleton;
do $boundary$
begin
 if has_any_column_privilege('portal_ci_fresh_read_executor','bito_portal_private.terms_evidence','INSERT') or has_table_privilege('portal_ci_fresh_terms_executor','bito_portal_private.prepared_media','SELECT') or has_any_column_privilege('portal_ci_fresh_terms_executor','public.biedingen','INSERT') then raise exception 'Read/legal role separation failed';end if;
end $boundary$;
select 'PASS: fresh restricted offer and legal ingress, current identity, artifact scope and evidence replay' as result;
