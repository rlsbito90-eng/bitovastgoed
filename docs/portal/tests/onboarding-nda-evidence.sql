\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Registration evidence is not terms_evidence and cannot grant offer access.
-- Only a later independently verified CRM binding may link it to a final proof.
create table bito_portal_private.onboarding_nda_evidence(
 id uuid primary key default gen_random_uuid(),
 account_id uuid not null references bito_portal_private.accounts(id),
 account_revision integer not null check(account_revision>=0),
 version_id uuid not null,
 terms_hash text not null,
 party jsonb not null check(jsonb_typeof(party)='object'),
 authority_attested boolean not null check(authority_attested),
 accepted_at timestamptz not null default now(),
 foreign key(version_id,terms_hash) references bito_portal_private.terms_versions(id,terms_hash),
 unique(account_id,account_revision,version_id)
);
alter table bito_portal_private.onboarding_nda_evidence enable row level security;
revoke all on bito_portal_private.onboarding_nda_evidence from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_offer_reader,portal_ci_terms_worker,portal_ci_internal_publication;
create role portal_ci_onboarding_executor nologin noinherit nobypassrls;
grant usage on schema bito_portal_private to portal_ci_onboarding_executor;
grant select on bito_portal_private.settings,bito_portal_private.accounts,bito_portal_private.terms_versions,bito_portal_private.terms_version_withdrawals,bito_portal_private.platform_document_activations to portal_ci_onboarding_executor;
grant select,insert on bito_portal_private.onboarding_nda_evidence to portal_ci_onboarding_executor;
create policy onboarding_settings on bito_portal_private.settings for select to portal_ci_onboarding_executor using(true);
create policy onboarding_accounts on bito_portal_private.accounts for select to portal_ci_onboarding_executor using(true);
create policy onboarding_versions on bito_portal_private.terms_versions for select to portal_ci_onboarding_executor using(kind='platform_nda');
create policy onboarding_withdrawals on bito_portal_private.terms_version_withdrawals for select to portal_ci_onboarding_executor using(true);
create policy onboarding_activations on bito_portal_private.platform_document_activations for select to portal_ci_onboarding_executor using(true);
create policy onboarding_evidence_read on bito_portal_private.onboarding_nda_evidence for select to portal_ci_onboarding_executor using(true);
create policy onboarding_evidence_insert on bito_portal_private.onboarding_nda_evidence for insert to portal_ci_onboarding_executor with check(true);
create function bito_portal_private.valid_onboarding_party(p jsonb)
returns boolean language plpgsql immutable security invoker set search_path='' as $party$
declare k text; maxlen integer;
begin
 if jsonb_typeof(p) is distinct from 'object' or (select count(*) from jsonb_object_keys(p))<>5 or not(p ?& array['naam','adres','land','registratienummer','vertegenwoordiger']) then return false;end if;
 foreach k in array array['naam','adres','land','registratienummer','vertegenwoordiger'] loop
  maxlen:=case k when 'adres' then 300 when 'land' then 100 when 'registratienummer' then 100 else 200 end;
  if jsonb_typeof(p->k) is distinct from 'string' or length(trim(p->>k)) not between 1 and maxlen or p->>k is distinct from trim(p->>k) then return false;end if;
 end loop;
 return true;
end $party$;
create function bito_portal_private.runtime_onboarding_nda(p_issuer text,p_subject text,p_cmd jsonb)
returns jsonb language plpgsql security definer set search_path='' as $onboarding$
declare a bito_portal_private.accounts%rowtype; v bito_portal_private.terms_versions%rowtype; e bito_portal_private.onboarding_nda_evidence%rowtype; act text:=p_cmd->>'actie';
begin
 if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>8192 then raise exception 'invalid_command';end if;
 if act='lezen' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>1 then raise exception 'invalid_command';end if;
 elsif act='bevestigen' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>7 or not(p_cmd ?& array['actie','versie','hash','accountRevision','partij','bevoegd','akkoord']) or p_cmd->'bevoegd' is distinct from 'true'::jsonb or p_cmd->'akkoord' is distinct from 'true'::jsonb or not bito_portal_private.valid_onboarding_party(p_cmd->'partij') or jsonb_typeof(p_cmd->'accountRevision') is distinct from 'number' then raise exception 'invalid_command';end if;
 else raise exception 'invalid_command';end if;
 perform pg_advisory_xact_lock(739128,1);
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=ac.identity_issuer
 where ac.identity_issuer=p_issuer and ac.identity_subject=p_subject and ac.status='in_beoordeling';
 if not found then raise exception 'account_not_available' using errcode='42501';end if;
 select * into v from bito_portal_private.terms_versions where kind='platform_nda' and valid_from<=now() order by version_no desc limit 1;
 if not found or not exists(select 1 from bito_portal_private.platform_document_activations x where x.terms_id=v.id) or (v.valid_until is not null and v.valid_until<=now()) or exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id) then raise exception 'terms_not_available';end if;
 select * into e from bito_portal_private.onboarding_nda_evidence where account_id=a.id and account_revision=a.revision and version_id=v.id;
 if act='bevestigen' then
  if p_cmd->>'versie' is distinct from v.id::text or p_cmd->>'hash' is distinct from v.terms_hash or p_cmd->>'accountRevision' is distinct from a.revision::text then raise exception 'terms_revision_conflict';end if;
  if e.id is not null and e.party is distinct from p_cmd->'partij' then raise exception 'onboarding_party_conflict';end if;
  if e.id is null then
   insert into bito_portal_private.onboarding_nda_evidence(account_id,account_revision,version_id,terms_hash,party,authority_attested)
   values(a.id,a.revision,v.id,v.terms_hash,p_cmd->'partij',true) returning * into e;
  end if;
 end if;
 return jsonb_build_object('status',case when e.id is null then 'akkoord_verplicht' else 'registratieakkoord' end,
 'accountRevision',a.revision,'versie',v.id,'nummer',v.version_no,'hash',v.terms_hash,'tekst',v.terms,'geldigTot',v.valid_until,'bewijs',e.id,'datum',e.accepted_at,'partij',e.party,'toegang',false);
end $onboarding$;
grant create on schema bito_portal_private to portal_ci_onboarding_executor;
alter function bito_portal_private.valid_onboarding_party(jsonb) owner to portal_ci_onboarding_executor;
alter function bito_portal_private.runtime_onboarding_nda(text,text,jsonb) owner to portal_ci_onboarding_executor;
revoke create on schema bito_portal_private from portal_ci_onboarding_executor;
revoke all on function bito_portal_private.valid_onboarding_party(jsonb),bito_portal_private.runtime_onboarding_nda(text,text,jsonb) from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_offer_reader,portal_ci_internal_publication;
grant execute on function bito_portal_private.runtime_onboarding_nda(text,text,jsonb) to portal_ci_terms_worker;
commit;
