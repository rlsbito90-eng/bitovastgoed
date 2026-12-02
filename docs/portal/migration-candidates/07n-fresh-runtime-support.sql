-- Review-only fresh support interfaces. No mail dispatch, scheduler or operational credentials.
create function bito_portal_private.consume_request_budget(p_surface text,p_client text)
returns boolean language plpgsql volatile set search_path='' as $rate$
declare w timestamptz:=date_trunc('minute',statement_timestamp()); max_global integer; max_client integer; n integer;
begin
 if p_surface is null or p_surface not in ('crm','portal','seller') or p_client is null or p_client !~ '^[a-f0-9]{64}$' then return false;end if;
 max_global:=case p_surface when 'crm' then 600 when 'portal' then 300 else 60 end;
 max_client:=case p_surface when 'crm' then 120 when 'portal' then 90 else 12 end;
 -- Check and increment the aggregate cap atomically; bounded even when
 -- attackers rotate client keys. Caps are provisional tuning values.
 insert into bito_portal_private.request_budgets as b(surface,window_start,client_key,used)
 values(p_surface,w,'*',1) on conflict(surface,window_start,client_key)
 do update set used=b.used+1 where b.used<max_global returning used into n;
 if not found then return false;end if;
 -- Prune old pseudonyms on the first successful aggregate request in a window.
 if n=1 then delete from bito_portal_private.request_budgets where surface=p_surface and window_start<w-interval '10 minutes';end if;
 insert into bito_portal_private.request_budgets as b(surface,window_start,client_key,used)
 values(p_surface,w,p_client,1) on conflict(surface,window_start,client_key)
 do update set used=b.used+1 where b.used<max_client returning used into n;
 return found;
end $rate$;

create function bito_portal_private.runtime_offer_email_preferences(p_issuer text,p_subject text,p_email text,p_cmd jsonb)
returns jsonb language plpgsql volatile set search_path='' as $pref$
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

create function bito_portal_private.preview_offer_mail_key(p_issuer text,p_subject text,p_email text,p_kind text,p_publication uuid)
returns text language plpgsql volatile set search_path='' as $plan$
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

-- Compatibility status endpoint; full offer access still requires verified email.
create function bito_portal_private.runtime_account_status(p_issuer text,p_subject text)
returns table(status text,toegang boolean) language plpgsql set search_path='' as $status$
declare a uuid;
begin
 a:=bito_portal_private.registreer_account(p_issuer,p_subject);
 return query select ac.status,(ac.status='goedgekeurd' and bito_portal_private.contact_is_current(ac.relatie_id,ac.contactpersoon_id)) from bito_portal_private.accounts ac where ac.id=a;
end $status$;
revoke all on function bito_portal_private.runtime_account_status(text,text),bito_portal_private.consume_request_budget(text,text),bito_portal_private.runtime_offer_email_preferences(text,text,text,jsonb),bito_portal_private.preview_offer_mail_key(text,text,text,text,uuid) from public,anon,authenticated,service_role;

-- Verified-email wrapper is a fresh runtime candidate, not an implicit operational grant.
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
