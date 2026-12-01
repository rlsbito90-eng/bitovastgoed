\set ON_ERROR_STOP on
-- Disposable rehearsal only; no mail sender, outbox, scheduler or production migration.
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
create role portal_ci_preferences_executor nologin noinherit nobypassrls;
create role portal_ci_preferences_worker nologin noinherit nobypassrls;
grant usage on schema bito_portal_private to portal_ci_preferences_executor,portal_ci_preferences_worker;
create table bito_portal_private.offer_email_preferences(
 account_id uuid not null references bito_portal_private.accounts(id) on delete restrict,
 account_revision integer not null check(account_revision>=0),
 version integer not null check(version>0),
 new_offer boolean not null,
 weekly_digest boolean not null,
 changed_at timestamptz not null default now(),
 primary key(account_id,account_revision,version)
);
alter table bito_portal_private.offer_email_preferences enable row level security;
revoke all on bito_portal_private.offer_email_preferences from public,anon,authenticated,service_role,portal_ci_preferences_worker;
grant select,insert on bito_portal_private.offer_email_preferences to portal_ci_preferences_executor;
grant select(id,revision,identity_issuer,identity_subject,status) on bito_portal_private.accounts to portal_ci_preferences_executor;
create policy preferences_history_read on bito_portal_private.offer_email_preferences for select to portal_ci_preferences_executor using(true);
create policy preferences_history_insert on bito_portal_private.offer_email_preferences for insert to portal_ci_preferences_executor with check(true);
create policy preferences_account_read on bito_portal_private.accounts for select to portal_ci_preferences_executor using(true);
grant execute on function bito_portal_private.runtime_live_access(text,text,text) to portal_ci_preferences_executor;

create function bito_portal_private.runtime_offer_email_preferences(p_issuer text,p_subject text,p_email text,p_cmd jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $pref$
declare a uuid; ar integer; v integer:=0; instant boolean:=false; weekly boolean:=false; previous bito_portal_private.offer_email_preferences%rowtype;
begin
 if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>1024 then raise exception 'invalid_preferences';end if;
 if p_cmd->>'actie'='lezen' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>1 then raise exception 'invalid_preferences';end if;
 elsif p_cmd->>'actie'='opslaan' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>5 or not(p_cmd ?& array['actie','accountRevision','version','nieuwAanbod','weekoverzicht'])
   or jsonb_typeof(p_cmd->'accountRevision') is distinct from 'number' or (p_cmd->>'accountRevision') !~ '^[0-9]{1,10}$'
   or jsonb_typeof(p_cmd->'version') is distinct from 'number' or (p_cmd->>'version') !~ '^[0-9]{1,10}$'
   or jsonb_typeof(p_cmd->'nieuwAanbod') is distinct from 'boolean' or jsonb_typeof(p_cmd->'weekoverzicht') is distinct from 'boolean' then raise exception 'invalid_preferences';end if;
  perform pg_advisory_xact_lock(739128,1);
 else raise exception 'invalid_preferences';end if;
 if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'preferences_not_available' using errcode='42501';end if;
 select id,revision into strict a,ar from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject and status='goedgekeurd';
 select * into previous from bito_portal_private.offer_email_preferences where account_id=a and account_revision=ar order by version desc limit 1;
 if found then v:=previous.version;instant:=previous.new_offer;weekly:=previous.weekly_digest;end if;
 if p_cmd->>'actie'='opslaan' then
  if (p_cmd->>'accountRevision')::bigint<>ar or (p_cmd->>'version')::bigint<>v then raise exception 'preferences_revision_conflict';end if;
  instant:=(p_cmd->>'nieuwAanbod')::boolean;weekly:=(p_cmd->>'weekoverzicht')::boolean;
  insert into bito_portal_private.offer_email_preferences(account_id,account_revision,version,new_offer,weekly_digest) values(a,ar,v+1,instant,weekly);
  v:=v+1;
 end if;
 return jsonb_build_object('accountRevision',ar,'version',v,'nieuwAanbod',instant,'weekoverzicht',weekly);
end $pref$;
grant create on schema bito_portal_private to portal_ci_preferences_executor;
alter function bito_portal_private.runtime_offer_email_preferences(text,text,text,jsonb) owner to portal_ci_preferences_executor;
revoke create on schema bito_portal_private from portal_ci_preferences_executor;
revoke all on function bito_portal_private.runtime_offer_email_preferences(text,text,text,jsonb) from public,anon,authenticated,service_role,portal_ci_v1_offer_reader,portal_ci_v1_action_worker;
grant execute on function bito_portal_private.runtime_offer_email_preferences(text,text,text,jsonb) to portal_ci_preferences_worker;
commit;
