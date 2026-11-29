\set ON_ERROR_STOP on
begin;
do $assert_platform$
declare actor constant uuid:='00000000-0000-4000-8000-000000000001';
 issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
 subject constant text:='http-approved';
 v1 uuid;v2 uuid;h text:=encode(sha256(convert_to('Synthetic platform terms','UTF8')),'hex');
 cmd jsonb;result jsonb;proof uuid;
begin
 insert into bito_portal_private.terms_versions(kind,version_no,terms,terms_hash,issued_by)
 values('platform_nda',1,'Synthetic platform terms',h,actor) returning id into v1;
 result:=bito_portal_private.runtime_platform_nda(issuer,subject,'{"actie":"lezen"}');
 if result->>'status' is distinct from 'akkoord_verplicht' or result->>'versie' is distinct from v1::text or result->>'bewijs' is not null then raise exception 'Initial platform status incorrect';end if;
 cmd:=jsonb_build_object('actie','bevestigen','versie',v1,'hash',h,'bevoegd',true,'akkoord',true);
 begin
  perform bito_portal_private.runtime_platform_nda(issuer,'http-pending',cmd);
  raise exception 'unexpected_success';
 exception when insufficient_privilege then null;end;
 begin
  perform bito_portal_private.runtime_platform_nda('wrong',subject,cmd);
  raise exception 'unexpected_success';
 exception when insufficient_privilege then null;end;
 begin
  perform bito_portal_private.runtime_platform_nda(issuer,subject,cmd||jsonb_build_object('bevoegd',false));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'invalid_command' then raise;end if;end;
 result:=bito_portal_private.runtime_platform_nda(issuer,subject,cmd);
 proof:=(result->>'bewijs')::uuid;
 if proof is null or result->>'status' is distinct from 'geaccepteerd' then raise exception 'Acceptance not recorded';end if;
 if bito_portal_private.runtime_platform_nda(issuer,subject,cmd) is distinct from result then raise exception 'Duplicate acceptance';end if;
 if bito_portal_private.runtime_platform_nda(issuer,subject,'{"actie":"lezen"}') is distinct from result then raise exception 'Read did not reuse evidence';end if;
 insert into bito_portal_private.terms_versions(kind,version_no,terms,terms_hash,issued_by)
 values('platform_nda',2,'Synthetic platform terms',h,actor) returning id into v2;
 if bito_portal_private.runtime_platform_nda(issuer,subject,'{"actie":"lezen"}')->>'status' is distinct from 'akkoord_verplicht' then raise exception 'Old acceptance reused for new version';end if;
 begin
  perform bito_portal_private.runtime_platform_nda(issuer,subject,cmd);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'terms_revision_conflict' then raise;end if;end;
 insert into bito_portal_private.terms_version_withdrawals(version_id,withdrawn_by,reason) values(v2,actor,'Synthetic withdrawal');
 begin
  perform bito_portal_private.runtime_platform_nda(issuer,subject,'{"actie":"lezen"}');
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'terms_not_available' then raise;end if;end;
 if not exists(select 1 from bito_portal_private.terms_evidence where id=proof and version_id=v1) then raise exception 'Historical evidence lost';end if;
 if has_function_privilege('authenticated','bito_portal_private.runtime_platform_nda(text,text,jsonb)','EXECUTE') or has_function_privilege('portal_ci_agreement_user','bito_portal_private.runtime_platform_nda(text,text,jsonb)','EXECUTE') or has_table_privilege('portal_ci_terms_worker','bito_portal_private.terms_evidence','SELECT,INSERT,UPDATE,DELETE') then raise exception 'Platform NDA role boundary';end if;
end $assert_platform$;
rollback;
select 'PASS: platform NDA exact acceptance, identity, idempotency, version change and withdrawal' as result;
