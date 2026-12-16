-- SEALED production seller legal evidence. No official document release, no
-- external accounts and no runtime activation. Default rollback.
do $install$
declare mode text:=coalesce(nullif(current_setting('bito.v3_seller_legal_mode',true),''),'rollback'); status text;
begin
 if mode not in ('rollback','install') or current_user<>'postgres' or session_user<>'postgres'
 or current_setting('bito.v3_target_project',true) is distinct from 'vyjocdlwfxrblusfngfq'
 or not exists(select 1 from seller_v3_review.pilot_control where singleton and staging_ref='vyjocdlwfxrblusfngfq' and not runtime_enabled)
 or not exists(select 1 from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass and conname='seller_v3_sealed_runtime' and convalidated)
 or exists(select 1 from pg_roles where rolname like 'bito_v3_%' and rolcanlogin)
 or exists(select 1 from seller_v3_review.accounts) or exists(select 1 from seller_v3_review.intakes)
 or to_regclass('seller_v3_review.legal_evidence') is not null
 or has_function_privilege('bito_connect_v3_closed_owner','bito_portal_private.pilot_legal_refs()','EXECUTE')
 then raise exception 'Sealed seller legal prerequisites failed';end if;
 begin
 create table seller_v3_review.legal_evidence(
  id uuid primary key default gen_random_uuid(), issuer text not null check(issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1'),
  subject uuid not null, email text not null check(email=lower(trim(email)) and length(email) between 3 and 254),
  refs jsonb not null check(jsonb_typeof(refs)='object' and octet_length(refs::text)<1024),
  accepted_at timestamptz not null default clock_timestamp(), unique(issuer,subject,email,refs)
 );
 alter table seller_v3_review.legal_evidence enable row level security;
 alter table seller_v3_review.legal_evidence owner to bito_connect_v3_closed_owner;
 revoke all on seller_v3_review.legal_evidence from public,anon,authenticated,service_role;
 grant execute on function bito_portal_private.pilot_legal_refs() to bito_connect_v3_closed_owner;
 create function seller_v3_review.seller_legal_current(p_issuer text,p_subject uuid,p_email text) returns boolean language plpgsql security definer set search_path='' as $fn$
 declare current_refs jsonb;
 begin
  if not seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq','seller') or p_issuer is distinct from 'https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1' or p_subject is null or p_email is null then return false;end if;
  perform pg_advisory_xact_lock_shared(hashtextextended('privacy_notice_nl',739145));
  perform pg_advisory_xact_lock_shared(hashtextextended('terms_of_use_nl',739145));
  current_refs:=bito_portal_private.pilot_legal_refs();
  return current_refs is not null and exists(select 1 from seller_v3_review.legal_evidence e where e.issuer=p_issuer and e.subject=p_subject and e.email=p_email and e.refs=current_refs);
 end $fn$;
 alter function seller_v3_review.seller_legal_current(text,uuid,text) owner to bito_connect_v3_closed_owner;
 revoke all on function seller_v3_review.seller_legal_current(text,uuid,text) from public,anon,authenticated,service_role;
 create function seller_v3_review.seller_legal_registration(p_issuer text,p_subject uuid,p_email text,p_cmd jsonb) returns jsonb language plpgsql security definer set search_path='' as $fn$
 declare refs jsonb; act text:=p_cmd->>'actie';
 begin
  if not seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq','seller') or seller_v3_review.intake_identity(p_issuer,p_subject,p_email) is distinct from true then raise exception 'seller_legal_denied' using errcode='42501';end if;
  if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>2048 then raise exception 'invalid_command';end if;
  perform pg_advisory_xact_lock_shared(hashtextextended('privacy_notice_nl',739145));
  perform pg_advisory_xact_lock_shared(hashtextextended('terms_of_use_nl',739145));
  refs:=bito_portal_private.pilot_legal_refs();
  if refs is null then raise exception 'terms_not_available';end if;
  if act='lezen' then
   if p_cmd is distinct from jsonb_build_object('actie','lezen') then raise exception 'invalid_command';end if;
  elsif act='bevestigen' then
   if p_cmd is distinct from jsonb_build_object('actie','bevestigen','legal',refs||jsonb_build_object('termsAccepted',true)) then raise exception 'terms_revision_conflict';end if;
   insert into seller_v3_review.legal_evidence(issuer,subject,email,refs) values(p_issuer,p_subject,p_email,refs) on conflict(issuer,subject,email,refs) do nothing;
  else raise exception 'invalid_command';end if;
  return jsonb_build_object('accepted',seller_v3_review.seller_legal_current(p_issuer,p_subject,p_email),'refs',refs);
 end $fn$;
 alter function seller_v3_review.seller_legal_registration(text,uuid,text,jsonb) owner to bito_connect_v3_closed_owner;
 revoke all on function seller_v3_review.seller_legal_registration(text,uuid,text,jsonb) from public,anon,authenticated,service_role;
 grant execute on function seller_v3_review.seller_legal_current(text,uuid,text),seller_v3_review.seller_legal_registration(text,uuid,text,jsonb) to bito_v3_seller_exec;
 if exists(select 1 from pg_roles r where r.rolname in ('anon','authenticated','service_role','bito_v3_admin_exec','bito_v3_scan_exec','bito_v3_transfer_exec','bito_v3_seller_login','bito_v3_seller_exec') and (
 has_table_privilege(r.oid,'seller_v3_review.legal_evidence'::regclass,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
 or has_function_privilege(r.oid,'seller_v3_review.seller_legal_current(text,uuid,text)'::regprocedure,'EXECUTE') is distinct from (r.rolname='bito_v3_seller_exec')
 or has_function_privilege(r.oid,'seller_v3_review.seller_legal_registration(text,uuid,text,jsonb)'::regprocedure,'EXECUTE') is distinct from (r.rolname='bito_v3_seller_exec'))) then raise exception 'Legal role boundary failed';end if;
 if seller_v3_review.seller_legal_current(null,null,null) is distinct from false or exists(select 1 from seller_v3_review.legal_evidence) then raise exception 'Legal seal failed';end if;
 begin
  perform seller_v3_review.seller_legal_registration(null,null,null,'{"actie":"lezen"}'::jsonb);
  raise exception 'Closed registration unexpectedly succeeded';
 exception when insufficient_privilege then null;
 end;
 if mode='rollback' then raise exception using errcode='PZ019',message='Intentional seller legal rollback';end if;
 status:='SEALED_INSTALLED';
 exception when sqlstate 'PZ019' then status:='PASS_ROLLED_BACK';
 end;
 if mode='rollback' and (to_regclass('seller_v3_review.legal_evidence') is not null or has_function_privilege('bito_connect_v3_closed_owner','bito_portal_private.pilot_legal_refs()','EXECUTE')) then raise exception 'Legal rollback failed';end if;
 perform set_config('bito.v3_seller_legal_result',jsonb_build_object('status',status,'tables',1,'functions',2,'runtime',false)::text,true);
end $install$;
select current_setting('bito.v3_seller_legal_result',true) result;
