\set ON_ERROR_STOP on
begin;
do $$
declare p uuid; c uuid; a uuid; r uuid; original uuid;
begin
 select id into strict p from bito_portal_private.publications where object_id='20000000-0000-4000-8000-000000000161';
 select id,relatie_id into strict a,r from bito_portal_private.accounts where identity_subject='http-approved';
 select id,candidate_id into strict original,c from bito_portal_private.interest_events where publication_id=p and account_id=a;
 if (select count(*) from public.object_pipeline where object_id='20000000-0000-4000-8000-000000000161' and relatie_id=r)<>1 or not exists(select 1 from public.object_pipeline where id=c and pipeline_fase='interesse_ontvangen' and not fee_akkoord and not nda_getekend) then raise exception 'Pipeline creation failed';end if;
 if not exists(select 1 from bito_portal_private.interest_events where id=original and outcome='toegevoegd') then raise exception 'No creation event';end if;
 if has_table_privilege('portal_ci_agreement_user','public.object_pipeline','SELECT,INSERT,UPDATE') or has_table_privilege('portal_ci_agreement_user','bito_portal_private.interest_events','SELECT,INSERT,UPDATE') then raise exception 'Direct table bypass';end if;
 perform set_config('portal_ci.interest_pub',p::text,true);
 perform set_config('portal_ci.interest_candidate',c::text,true);
 -- Delete synthetic events solely inside this rollback test to exercise a
 -- fresh submission against each pre-existing candidate state.
 delete from bito_portal_private.interest_events where id=original;
 update public.object_pipeline set pipeline_fase='onderhandeling',notities='existing negotiation' where id=c;
end $$;
set local role portal_ci_agreement_user;
select bito_portal_private.runtime_interest_api('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved',jsonb_build_object('actie','interesse','id',current_setting('portal_ci.interest_pub'),'revision',7));
reset role;
do $$ begin
 if not exists(select 1 from public.object_pipeline where id=current_setting('portal_ci.interest_candidate')::uuid and pipeline_fase='onderhandeling' and notities='existing negotiation') then raise exception 'Negotiation regressed';end if;
 if not exists(select 1 from bito_portal_private.interest_events where publication_id=current_setting('portal_ci.interest_pub')::uuid and outcome='bestaand') then raise exception 'Existing reaction missing';end if;
 delete from bito_portal_private.interest_events where publication_id=current_setting('portal_ci.interest_pub')::uuid;
 update public.object_pipeline set pipeline_fase='afgevallen',soft_deleted_at=now() where id=current_setting('portal_ci.interest_candidate')::uuid;
end $$;
set local role portal_ci_agreement_user;
select bito_portal_private.runtime_interest_api('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved',jsonb_build_object('actie','interesse','id',current_setting('portal_ci.interest_pub'),'revision',7));
reset role;
do $$ begin
 if not exists(select 1 from public.object_pipeline where id=current_setting('portal_ci.interest_candidate')::uuid and pipeline_fase='afgevallen' and soft_deleted_at is not null) or not exists(select 1 from bito_portal_private.interest_events where publication_id=current_setting('portal_ci.interest_pub')::uuid and outcome='herbeoordelen') then raise exception 'Automatic reactivation';end if;
 delete from bito_portal_private.interest_events where publication_id=current_setting('portal_ci.interest_pub')::uuid;
 update public.object_pipeline set pipeline_fase='teaser_verstuurd',soft_deleted_at=null,interesse_niveau='zeer_warm' where id=current_setting('portal_ci.interest_candidate')::uuid;
end $$;
set local role portal_ci_agreement_user;
select bito_portal_private.runtime_interest_api('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved',jsonb_build_object('actie','interesse','id',current_setting('portal_ci.interest_pub'),'revision',7));
reset role;
do $$ begin
 if not exists(select 1 from public.object_pipeline where id=current_setting('portal_ci.interest_candidate')::uuid and pipeline_fase='interesse_ontvangen' and interesse_niveau='zeer_warm') or not exists(select 1 from bito_portal_private.interest_events where publication_id=current_setting('portal_ci.interest_pub')::uuid and outcome='fase_bijgewerkt') then raise exception 'Early stage progression failed';end if;
end $$;
update public.objecten set portal_ci_beschikbaar=false where id='20000000-0000-4000-8000-000000000161';
set local role portal_ci_agreement_user;
do $$ begin
 begin
  perform bito_portal_private.runtime_interest_api('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved',jsonb_build_object('actie','interesse','id',current_setting('portal_ci.interest_pub'),'revision',7));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'interest_not_available' then raise;end if;end;
end $$;
reset role;
rollback;
select 'PASS: interest idempotency, shared candidate, no regression or revival, current access' as result;
