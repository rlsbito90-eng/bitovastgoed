\set ON_ERROR_STOP on
-- Final release/recovery rehearsal on the disposable database only.
-- No deletion or rewrite of legal evidence, bids, audit or release history.
begin;
do $guard$
begin
 if current_database()<>'portal_ci' or not exists(select 1 from bito_portal_private.accounts where identity_subject='synthetic-verified-source-http') then raise exception 'Not disposable V1 fixture';end if;
end $guard$;
do $test$
declare issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
 sub constant text:='synthetic-verified-source-http'; email constant text:='legal-source@example.invalid';
 obj constant uuid:='20000000-0000-4000-8000-000000000161';
 p uuid; rev integer; m uuid; nda jsonb; accepted jsonb; evidence_count bigint; bids_count bigint; events_count bigint; accounts_count bigint; releases_count bigint; r text;
begin
 select id,released_revision into strict p,rev from bito_portal_private.publications where object_id=obj and status='gepubliceerd';
 select id into strict m from bito_portal_private.media_releases where publication_id=p and revision=rev and hoofdfoto;
 if not bito_portal_private.runtime_live_access(issuer,sub,email) then raise exception 'Recovery baseline not approved';end if;
 nda:=bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','lezen','soort','object_nda','id',p,'revision',rev));
 accepted:=bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','bevestigen','soort','object_nda','id',p,'revision',rev,'versie',nda->>'versie','hash',nda->>'hash','bevoegd',true,'akkoord',true));
 if accepted->>'bewijs' is null then raise exception 'Baseline NDA missing';end if;
 insert into bito_portal_private.released_brochures(publication_id,revision,data) values(p,rev,convert_to('%PDF-recovery-fixture','UTF8')) on conflict do nothing;
 if bito_portal_private.runtime_v1_offer_detail(issuer,sub,email,p) is null or not exists(select 1 from bito_portal_private.runtime_v1_media(issuer,sub,email,p,rev,m)) or not exists(select 1 from bito_portal_private.runtime_v1_brochure(issuer,sub,email,p,rev)) then raise exception 'Recovery positive control failed';end if;
 select count(*) into evidence_count from bito_portal_private.terms_evidence;
 select count(*) into bids_count from public.biedingen;
 select count(*) into events_count from bito_portal_private.interest_events;
 select count(*) into accounts_count from bito_portal_private.accounts;
 select count(*) into releases_count from bito_portal_private.publication_versions;

 update bito_portal_private.settings set enabled=false where singleton;
 if bito_portal_private.runtime_live_access(issuer,sub,email) or bito_portal_private.runtime_v1_offer_detail(issuer,sub,email,p) is not null or exists(select 1 from bito_portal_private.runtime_v1_offer_page(issuer,sub,email,null,25)) or exists(select 1 from bito_portal_private.runtime_v1_locked_page(issuer,sub,email,null,25)) or exists(select 1 from bito_portal_private.runtime_v1_media(issuer,sub,email,p,rev,m)) or exists(select 1 from bito_portal_private.runtime_v1_brochure(issuer,sub,email,p,rev)) or bito_portal_private.runtime_brochure_input(p,rev) is not null then raise exception 'Kill switch leaked offer or artifact';end if;
 begin
  perform bito_portal_private.runtime_account_status(issuer,'synthetic-disabled-registration');
  raise exception 'unexpected_success';
 exception when insufficient_privilege then null;end;
 begin
  perform bito_portal_private.runtime_v1_action(issuer,sub,email,jsonb_build_object('actie','interesse','id',p,'revision',rev));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'terms_not_available' then raise;end if;end;
 begin
  perform bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','bevestigen','soort','object_nda','id',p,'revision',rev,'versie',nda->>'versie','hash',nda->>'hash','bevoegd',true,'akkoord',true));
  raise exception 'unexpected_success';
 exception when insufficient_privilege then null;end;
 if (select count(*) from bito_portal_private.terms_evidence)<>evidence_count or (select count(*) from public.biedingen)<>bids_count or (select count(*) from bito_portal_private.interest_events)<>events_count or (select count(*) from bito_portal_private.accounts)<>accounts_count or (select count(*) from bito_portal_private.publication_versions)<>releases_count then raise exception 'Disabled portal mutated retained history';end if;

 -- Explicit restoration in a rolled-back rehearsal only, never automatic.
 update bito_portal_private.settings set enabled=true where singleton;
 if not bito_portal_private.runtime_live_access(issuer,sub,email) or bito_portal_private.runtime_v1_offer_detail(issuer,sub,email,p) is null or not exists(select 1 from bito_portal_private.runtime_v1_media(issuer,sub,email,p,rev,m)) then raise exception 'Explicit restoration failed';end if;
 if bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','lezen','soort','object_nda','id',p,'revision',rev))->>'bewijs' is distinct from accepted->>'bewijs' then raise exception 'Recovery changed legal evidence';end if;

 foreach r in array array['anon','authenticated','service_role'] loop
  if has_schema_privilege(r,'bito_portal_private','USAGE') or has_schema_privilege(r,'bito_portal_private','CREATE') then raise exception 'Private schema exposed: %',r;end if;
 end loop;
 if has_function_privilege('authenticated','bito_portal_private.runtime_v1_action(text,text,text,jsonb)','EXECUTE') or has_function_privilege('portal_ci_v1_action_worker','bito_portal_private.runtime_bid_api(text,text,jsonb)','EXECUTE') or has_table_privilege('portal_ci_v1_offer_reader','bito_portal_private.prepared_media','SELECT') or has_table_privilege('portal_ci_rate_worker','bito_portal_private.request_budgets','SELECT,INSERT,UPDATE,DELETE') then raise exception 'Worker privilege boundary failed';end if;
end $test$;
rollback;
select 'PASS: V1 emergency disable, denied actions and file access, retained history, explicit recovery, private ACL boundaries' as result;
