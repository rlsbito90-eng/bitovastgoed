\set ON_ERROR_STOP on
-- Local rehearsal, not a production migration. No real ingress identities.
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
create role portal_ci_rate_executor nologin noinherit nobypassrls;
create role portal_ci_rate_worker nologin noinherit nobypassrls;
grant usage on schema bito_portal_private to portal_ci_rate_executor,portal_ci_rate_worker;
create table bito_portal_private.request_budgets(
 surface text not null check(surface in ('crm','portal','seller')),
 window_start timestamptz not null,
 client_key text not null check(client_key='*' or client_key~'^[a-f0-9]{64}$'),
 used integer not null check(used between 1 and 600),
 primary key(surface,window_start,client_key)
);
alter table bito_portal_private.request_budgets enable row level security;
revoke all on bito_portal_private.request_budgets from public,anon,authenticated,service_role,portal_ci_rate_worker;
grant select,insert,update,delete on bito_portal_private.request_budgets to portal_ci_rate_executor;
create policy rate_rows on bito_portal_private.request_budgets for all to portal_ci_rate_executor using(true) with check(true);
-- Serialize one short transaction per surface/window using the aggregate row.
-- Rejected per-client requests do not create new client rows beyond the global
-- budget; a global rejected attempt makes no additional writes.
create function bito_portal_private.consume_request_budget(p_surface text,p_client text)
returns boolean language plpgsql volatile security definer set search_path='' as $rate$
declare w timestamptz:=date_trunc('minute',statement_timestamp()); max_global integer; max_client integer; n integer;
begin
 if p_surface is null or p_surface not in ('crm','portal','seller') or p_client is null or p_client !~ '^[a-f0-9]{64}$' then return false;end if;
 max_global:=case p_surface when 'crm' then 600 when 'portal' then 300 else 60 end;
 max_client:=case p_surface when 'crm' then 120 when 'portal' then 90 else 12 end;
 -- Serialize admission by surface, including the first request of a window.
 -- A client already at its own cap must not consume any further shared capacity.
 perform pg_advisory_xact_lock(739132,case p_surface when 'crm' then 1 when 'portal' then 2 else 3 end);
 if exists(select 1 from bito_portal_private.request_budgets b where b.surface=p_surface and b.window_start=w and b.client_key=p_client and b.used>=max_client) then return false;end if;
 -- Aggregate and client admission remain atomic; rotating keys cannot bypass the cap.
 insert into bito_portal_private.request_budgets as b(surface,window_start,client_key,used)
 values(p_surface,w,'*',1) on conflict(surface,window_start,client_key)
 do update set used=b.used+1 where b.used<max_global returning used into n;
 if not found then return false;end if;
 -- Prune old pseudonyms on the first successful aggregate request in a window.
 if n=1 then delete from bito_portal_private.request_budgets where surface=p_surface and window_start<w-interval '10 minutes';end if;
 insert into bito_portal_private.request_budgets as b(surface,window_start,client_key,used)
 values(p_surface,w,p_client,1) on conflict(surface,window_start,client_key)
 do update set used=b.used+1 where b.used<max_client returning used into n;
 if not found then raise exception 'rate_admission_inconsistent';end if;
 return true;
end $rate$;
grant create on schema bito_portal_private to portal_ci_rate_executor;
alter function bito_portal_private.consume_request_budget(text,text) owner to portal_ci_rate_executor;
revoke create on schema bito_portal_private from portal_ci_rate_executor;
revoke all on function bito_portal_private.consume_request_budget(text,text) from public,anon,authenticated,service_role,portal_ci_v1_action_worker,portal_ci_v1_offer_reader;
grant execute on function bito_portal_private.consume_request_budget(text,text) to portal_ci_rate_worker;
commit;
