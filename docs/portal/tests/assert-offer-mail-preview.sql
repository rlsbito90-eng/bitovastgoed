\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
do $test$
declare issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
 sub constant text:='synthetic-verified-source-http'; email constant text:='legal-source@example.invalid';
 obj constant uuid:='20000000-0000-4000-8000-000000000161';
 admin constant uuid:='00000000-0000-4000-8000-000000000001';
 p uuid; rev integer; a uuid; ar integer; r jsonb; nda jsonb; cmd jsonb; instant_key text; weekly_key text;
begin
 select id,revision into strict a,ar from bito_portal_private.accounts where identity_issuer=issuer and identity_subject=sub;
 select id,released_revision into strict p,rev from bito_portal_private.publications where object_id=obj and status='gepubliceerd';
 if bito_portal_private.preview_offer_mail_key(issuer,sub,email,'nieuw_aanbod',p) is not null or bito_portal_private.preview_offer_mail_key(issuer,sub,email,'weekoverzicht',null) is not null then raise exception 'Default-off preferences leaked mail eligibility';end if;
 cmd:=jsonb_build_object('actie','opslaan','accountRevision',ar,'version',0,'nieuwAanbod',true,'weekoverzicht',true);
 r:=bito_portal_private.runtime_offer_email_preferences(issuer,sub,email,cmd);
 if bito_portal_private.preview_offer_mail_key(issuer,sub,email,'nieuw_aanbod',p) is not null then raise exception 'Offer mail eligible before required object NDA';end if;
 nda:=bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','lezen','soort','object_nda','id',p,'revision',rev));
 perform bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','bevestigen','soort','object_nda','id',p,'revision',rev,'versie',nda->>'versie','hash',nda->>'hash','bevoegd',true,'akkoord',true));
 instant_key:=bito_portal_private.preview_offer_mail_key(issuer,sub,email,'nieuw_aanbod',p);
 weekly_key:=bito_portal_private.preview_offer_mail_key(issuer,sub,email,'weekoverzicht',null);
 if instant_key is distinct from 'connect:nieuw_aanbod:'||a::text||':'||p::text or weekly_key is distinct from 'connect:weekoverzicht:'||a::text||':'||to_char(date_trunc('week',now() at time zone 'Europe/Amsterdam')::date,'YYYY-MM-DD') then raise exception 'Unexpected deduplication key';end if;
 if bito_portal_private.preview_offer_mail_key(issuer,sub,email,'nieuw_aanbod',p) is distinct from instant_key or bito_portal_private.preview_offer_mail_key(issuer,sub,email,'weekoverzicht',null) is distinct from weekly_key then raise exception 'Unstable mail key';end if;
 if bito_portal_private.preview_offer_mail_key(issuer,sub,'wrong@example.invalid','nieuw_aanbod',p) is not null or bito_portal_private.preview_offer_mail_key(issuer,sub,email,'nieuw_aanbod',gen_random_uuid()) is not null or bito_portal_private.preview_offer_mail_key(issuer,sub,email,'weekoverzicht',p) is not null then raise exception 'Invalid mail scope accepted';end if;
 perform bito_portal_private.runtime_offer_email_preferences(issuer,sub,email,cmd||'{"version":1,"nieuwAanbod":false,"weekoverzicht":false}'::jsonb);
 if bito_portal_private.preview_offer_mail_key(issuer,sub,email,'nieuw_aanbod',p) is not null or bito_portal_private.preview_offer_mail_key(issuer,sub,email,'weekoverzicht',null) is not null then raise exception 'Opt-out ignored';end if;
 perform bito_portal_private.runtime_offer_email_preferences(issuer,sub,email,cmd||'{"version":2}'::jsonb);
 perform bito_portal_private.runtime_inbox_transition(admin,a,ar,'opschorten');
 if bito_portal_private.preview_offer_mail_key(issuer,sub,email,'nieuw_aanbod',p) is not null or bito_portal_private.preview_offer_mail_key(issuer,sub,email,'weekoverzicht',null) is not null then raise exception 'Suspension ignored';end if;
 if has_function_privilege('authenticated','bito_portal_private.preview_offer_mail_key(text,text,text,text,uuid)','EXECUTE') or has_table_privilege('portal_ci_mail_plan_worker','bito_portal_private.offer_email_preferences','SELECT') then raise exception 'Mail preview worker scope exceeded';end if;
end $test$;
rollback;
select 'PASS: mail eligibility and stable keys; no dispatch, opt-out and suspension honored' as result;
