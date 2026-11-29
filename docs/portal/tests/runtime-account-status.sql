\set ON_ERROR_STOP on
-- Synthetic fixture only. Production needs verified contact-active semantics.
begin;
do $$ begin
 if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;
end $$;
alter table public.relatie_contactpersonen add column portal_ci_actief boolean not null default true;
grant select(portal_ci_actief) on public.relatie_contactpersonen to portal_ci_executor;

-- One operation returns only status and current access, never CRM or account IDs.
create function bito_portal_private.runtime_account_status(p_issuer text,p_subject text)
returns table(status text,toegang boolean)
language plpgsql security definer set search_path='' as $$
declare v_account uuid;
begin
 v_account:=bito_portal_private.runtime_registreer(p_issuer,p_subject);
 return query
 select a.status, (a.status='goedgekeurd' and exists(
   select 1 from public.relatie_contactpersonen c
   where c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and c.portal_ci_actief
 )) from bito_portal_private.accounts a where a.id=v_account;
end $$;
grant create on schema bito_portal_private to portal_ci_executor;
alter function bito_portal_private.runtime_account_status(text,text) owner to portal_ci_executor;
revoke create on schema bito_portal_private from portal_ci_executor;
revoke all on function bito_portal_private.runtime_account_status(text,text) from public,anon,authenticated,service_role,portal_ci_review;
grant execute on function bito_portal_private.runtime_account_status(text,text) to portal_ci_registration;
-- The external runtime no longer needs the raw account ID.
revoke execute on function bito_portal_private.runtime_registreer(text,text) from portal_ci_registration;
commit;
