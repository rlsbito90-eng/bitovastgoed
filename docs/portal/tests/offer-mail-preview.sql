\set ON_ERROR_STOP on
-- Dry-run only: no outbox, dispatch, mail addresses or external scheduler.
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
create role portal_ci_mail_plan_executor nologin noinherit nobypassrls;
create role portal_ci_mail_plan_worker nologin noinherit nobypassrls;
grant usage on schema bito_portal_private to portal_ci_mail_plan_executor,portal_ci_mail_plan_worker;
grant select(id,identity_issuer,identity_subject,status) on bito_portal_private.accounts to portal_ci_mail_plan_executor;
create policy mail_plan_account_read on bito_portal_private.accounts for select to portal_ci_mail_plan_executor using(true);
grant execute on function bito_portal_private.runtime_offer_email_preferences(text,text,text,jsonb),bito_portal_private.runtime_v1_offer_detail(text,text,text,uuid),bito_portal_private.runtime_v1_offer_page(text,text,text,uuid,integer) to portal_ci_mail_plan_executor;
create function bito_portal_private.preview_offer_mail_key(p_issuer text,p_subject text,p_email text,p_kind text,p_publication uuid)
returns text language plpgsql volatile security definer set search_path='' as $plan$
declare prefs jsonb; account uuid; week_start date;
begin
 if p_kind is null or p_kind not in ('nieuw_aanbod','weekoverzicht') or (p_kind='nieuw_aanbod') is distinct from (p_publication is not null) then return null;end if;
 -- This is only an eligibility preview, not authorization to deliver.
 -- Identity and current email must come from an independently verified provider.
 begin
  prefs:=bito_portal_private.runtime_offer_email_preferences(p_issuer,p_subject,p_email,'{"actie":"lezen"}');
 exception when insufficient_privilege then return null;end;
 select id into account from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject and status='goedgekeurd';
 if account is null then return null;end if;
 if p_kind='nieuw_aanbod' then
  if prefs->'nieuwAanbod' is distinct from 'true'::jsonb or bito_portal_private.runtime_v1_offer_detail(p_issuer,p_subject,p_email,p_publication) is null then return null;end if;
  -- Stable across revisions, including republication. The future event
  -- producer must supply a genuinely new release, not scan old offers.
  return 'connect:nieuw_aanbod:'||account::text||':'||p_publication::text;
 end if;
 if prefs->'weekoverzicht' is distinct from 'true'::jsonb or not exists(select 1 from bito_portal_private.runtime_v1_offer_page(p_issuer,p_subject,p_email,null,1)) then return null;end if;
 week_start:=date_trunc('week',now() at time zone 'Europe/Amsterdam')::date;
 return 'connect:weekoverzicht:'||account::text||':'||to_char(week_start,'YYYY-MM-DD');
end $plan$;
grant create on schema bito_portal_private to portal_ci_mail_plan_executor;
alter function bito_portal_private.preview_offer_mail_key(text,text,text,text,uuid) owner to portal_ci_mail_plan_executor;
revoke create on schema bito_portal_private from portal_ci_mail_plan_executor;
revoke all on function bito_portal_private.preview_offer_mail_key(text,text,text,text,uuid) from public,anon,authenticated,service_role,portal_ci_preferences_worker,portal_ci_v1_offer_reader;
grant execute on function bito_portal_private.preview_offer_mail_key(text,text,text,text,uuid) to portal_ci_mail_plan_worker;
commit;
