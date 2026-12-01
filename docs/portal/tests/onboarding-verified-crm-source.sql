\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Real source-column names; synthetic rows only. Installed after historical
-- isolated regressions so the stricter adapter cannot use the old commands.
alter table public.relaties add column bedrijfsnaam text,add column kvk_nummer text,add column vestigingsadres text,add column vestigingspostcode text,add column vestigingsplaats text,add column vestigingsland text;
alter table public.relatie_contactpersonen add column naam text;
update public.relaties set bedrijfsnaam=label,kvk_nummer='12345678',vestigingsadres='Synthetic street 1',vestigingspostcode='1234 AB',vestigingsplaats='Synthetic city',vestigingsland='Nederland' where id='00000000-0000-4000-8000-000000000010';
update public.relatie_contactpersonen set naam=label,email='legal-source@example.invalid' where id='00000000-0000-4000-8000-000000000010';
grant select(bedrijfsnaam,kvk_nummer,vestigingsadres,vestigingspostcode,vestigingsplaats,vestigingsland) on public.relaties to portal_ci_onboarding_review_executor;
grant select(naam,email) on public.relatie_contactpersonen to portal_ci_onboarding_review_executor;
-- PostgreSQL row locking requires UPDATE privilege on at least one column.
-- Dedicated NOLOGIN executor can acquire a share lock but cannot change a
-- CRM row: column-level id grant only, with an update policy rejecting writes.
grant update(id) on public.relaties,public.relatie_contactpersonen to portal_ci_onboarding_review_executor;
create policy legal_source_relation_lock on public.relaties for update to portal_ci_onboarding_review_executor using(true) with check(false);
create policy legal_source_contact_lock on public.relatie_contactpersonen for update to portal_ci_onboarding_review_executor using(true) with check(false);
create function bito_portal_private.normalize_legal_source(p text)
returns text language sql immutable security invoker set search_path='' as $norm$
 select normalize(btrim(regexp_replace(coalesce(p,''),'[[:space:]]+',' ','g')),NFC)
$norm$;
create function bito_portal_private.assert_legal_source(p_relation uuid,p_contact uuid,p_party jsonb,p_email text)
returns void language plpgsql security invoker set search_path='' as $source$
declare r record; c record; actual jsonb; k text;
begin
 if not bito_portal_private.valid_onboarding_party(p_party) or p_email is null or length(p_email)>254 or p_email<>lower(btrim(p_email)) or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'applicant_identity_not_verified';end if;
 -- Lock relation then contact until the enclosing approval transaction ends.
 select x.bedrijfsnaam,x.kvk_nummer,x.vestigingsadres,x.vestigingspostcode,x.vestigingsplaats,x.vestigingsland into r from public.relaties x where x.id=p_relation and x.soft_deleted_at is null for share of x;
 if not found then raise exception 'onboarding_party_conflict';end if;
 select x.naam,x.email into c from public.relatie_contactpersonen x where x.id=p_contact and x.relatie_id=p_relation and x.portal_ci_actief for share of x;
 if not found or lower(btrim(coalesce(c.email,''))) is distinct from p_email then raise exception 'onboarding_party_conflict';end if;
 if bito_portal_private.normalize_legal_source(r.vestigingsadres)='' or bito_portal_private.normalize_legal_source(r.vestigingspostcode)='' or bito_portal_private.normalize_legal_source(r.vestigingsplaats)='' then raise exception 'onboarding_party_conflict';end if;
 actual:=jsonb_build_object('naam',r.bedrijfsnaam,'registratienummer',r.kvk_nummer,'adres',r.vestigingsadres||' '||r.vestigingspostcode||' '||r.vestigingsplaats,'land',r.vestigingsland,'vertegenwoordiger',c.naam);
 foreach k in array array['naam','registratienummer','adres','land','vertegenwoordiger'] loop
  if bito_portal_private.normalize_legal_source(actual->>k)='' or bito_portal_private.normalize_legal_source(actual->>k) is distinct from bito_portal_private.normalize_legal_source(p_party->>k) then raise exception 'onboarding_party_conflict';end if;
 end loop;
end $source$;
create function bito_portal_private.runtime_approve_verified_source(p_actor uuid,p_cmd jsonb,p_email text)
returns jsonb language plpgsql security definer set search_path='' as $approval$
declare a bito_portal_private.accounts%rowtype; prior bito_portal_private.onboarding_nda_bindings%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>8192 then raise exception 'invalid_review';end if;
 perform pg_advisory_xact_lock(739128,1);
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=ac.identity_issuer where ac.id=(p_cmd->>'accountId')::uuid and ac.status='in_beoordeling' and ac.revision::text=p_cmd->>'expectedRevision' for update of ac;
 if not found then raise exception 'onboarding_review_conflict';end if;
 -- Never carry historic object or fee proofs across a changed legal scope.
 select * into prior from bito_portal_private.onboarding_nda_bindings where account_id=a.id order by approved_revision desc limit 1;
 if found then
  if prior.relation_id::text is distinct from p_cmd->>'relatieId' or prior.contact_id::text is distinct from p_cmd->>'contactpersoonId' or prior.verified_party is distinct from p_cmd->'partij' then raise exception 'onboarding_party_change_review_required';end if;
 elsif exists(select 1 from bito_portal_private.terms_evidence where account_id=a.id) then raise exception 'evidence_review_required';end if;
 perform bito_portal_private.assert_legal_source((p_cmd->>'relatieId')::uuid,(p_cmd->>'contactpersoonId')::uuid,p_cmd->'partij',p_email);
 return bito_portal_private.runtime_approve_onboarding(p_actor,p_cmd,true);
end $approval$;
create function bito_portal_private.runtime_reactivate_verified_source(p_actor uuid,p_cmd jsonb,p_email text)
returns jsonb language plpgsql security definer set search_path='' as $reactivate$
declare a bito_portal_private.accounts%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>8192 then raise exception 'invalid_review';end if;
 perform pg_advisory_xact_lock(739128,1);
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=ac.identity_issuer where ac.id=(p_cmd->>'accountId')::uuid and ac.status='opgeschort' and ac.revision::text=p_cmd->>'expectedRevision' for update of ac;
 if not found then raise exception 'onboarding_review_conflict';end if;
 perform bito_portal_private.assert_legal_source((p_cmd->>'relatieId')::uuid,(p_cmd->>'contactpersoonId')::uuid,p_cmd->'partij',p_email);
 return bito_portal_private.runtime_reactivate_onboarding(p_actor,p_cmd,true);
end $reactivate$;
grant create on schema bito_portal_private to portal_ci_onboarding_review_executor;
alter function bito_portal_private.normalize_legal_source(text) owner to portal_ci_onboarding_review_executor;
alter function bito_portal_private.assert_legal_source(uuid,uuid,jsonb,text) owner to portal_ci_onboarding_review_executor;
alter function bito_portal_private.runtime_approve_verified_source(uuid,jsonb,text) owner to portal_ci_onboarding_review_executor;
alter function bito_portal_private.runtime_reactivate_verified_source(uuid,jsonb,text) owner to portal_ci_onboarding_review_executor;
revoke create on schema bito_portal_private from portal_ci_onboarding_review_executor;
revoke all on function bito_portal_private.normalize_legal_source(text),bito_portal_private.assert_legal_source(uuid,uuid,jsonb,text),bito_portal_private.runtime_approve_verified_source(uuid,jsonb,text),bito_portal_private.runtime_reactivate_verified_source(uuid,jsonb,text) from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_terms_worker,portal_ci_offer_reader,portal_ci_internal_publication,portal_ci_inbox_worker;
revoke execute on function bito_portal_private.runtime_approve_onboarding(uuid,jsonb,boolean),bito_portal_private.runtime_reactivate_onboarding(uuid,jsonb,boolean) from portal_ci_onboarding_review_worker;
grant execute on function bito_portal_private.runtime_approve_verified_source(uuid,jsonb,text),bito_portal_private.runtime_reactivate_verified_source(uuid,jsonb,text) to portal_ci_onboarding_review_worker;
-- Cut over inbox display to actual CRM source names after historical tests.
-- The explicit synthetic active predicate is retained pending real revocation policy.
grant select(bedrijfsnaam) on public.relaties to portal_ci_inbox_executor;
grant select(naam) on public.relatie_contactpersonen to portal_ci_inbox_executor;
create or replace function bito_portal_private.runtime_inbox_contacts(p_actor uuid,p_account uuid,p_revision integer,p_email text)
returns jsonb language plpgsql stable security definer set search_path='' as $contacts$
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if not exists(select 1 from bito_portal_private.accounts a join bito_portal_private.settings s on s.singleton and s.test_issuer=a.identity_issuer where a.id=p_account and a.revision=p_revision) then raise exception 'onboarding_review_conflict';end if;
 if p_email is null or length(p_email)>254 or p_email<>lower(btrim(p_email)) or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then return '[]'::jsonb;end if;
 return coalesce((select jsonb_agg(q.item order by q.id) from (
 select c.id,jsonb_build_object('relatieId',r.id,'contactpersoonId',c.id,'label',left(r.bedrijfsnaam||' — '||c.naam,500)) item
 from public.relatie_contactpersonen c join public.relaties r on r.id=c.relatie_id and r.soft_deleted_at is null
 where c.portal_ci_actief and lower(trim(c.email))=p_email and nullif(trim(c.naam),'') is not null and nullif(trim(r.bedrijfsnaam),'') is not null order by c.id limit 11) q),'[]'::jsonb);
end $contacts$;
revoke select(label) on public.relaties,public.relatie_contactpersonen from portal_ci_inbox_executor;
-- Dedicated read-only live access port. No registration or mutation grants.
create role portal_ci_live_access_executor nologin noinherit nobypassrls;
create role portal_ci_live_access_worker nologin noinherit nobypassrls;
grant usage on schema public,bito_portal_private to portal_ci_live_access_executor;
grant usage on schema bito_portal_private to portal_ci_live_access_worker;
grant select on bito_portal_private.accounts,bito_portal_private.settings,bito_portal_private.onboarding_nda_bindings to portal_ci_live_access_executor;
grant select(id,bedrijfsnaam,kvk_nummer,vestigingsadres,vestigingspostcode,vestigingsplaats,vestigingsland,soft_deleted_at) on public.relaties to portal_ci_live_access_executor;
grant select(id,relatie_id,naam,email,portal_ci_actief) on public.relatie_contactpersonen to portal_ci_live_access_executor;
create policy live_access_accounts on bito_portal_private.accounts for select to portal_ci_live_access_executor using(true);
create policy live_access_settings on bito_portal_private.settings for select to portal_ci_live_access_executor using(true);
create policy live_access_bindings on bito_portal_private.onboarding_nda_bindings for select to portal_ci_live_access_executor using(true);
create policy live_access_relations on public.relaties for select to portal_ci_live_access_executor using(true);
create policy live_access_contacts on public.relatie_contactpersonen for select to portal_ci_live_access_executor using(true);
grant execute on function bito_portal_private.normalize_legal_source(text) to portal_ci_live_access_executor;
create function bito_portal_private.runtime_live_access(p_issuer text,p_subject text,p_email text)
returns boolean language sql stable security definer set search_path='' as $access$
 select exists(
 select 1 from bito_portal_private.accounts a
 join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=a.identity_issuer
 join public.relaties r on r.id=a.relatie_id and r.soft_deleted_at is null
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and c.portal_ci_actief
 join lateral(select b.relation_id,b.contact_id,b.verified_party from bito_portal_private.onboarding_nda_bindings b where b.account_id=a.id order by b.approved_revision desc limit 1) b on b.relation_id=r.id and b.contact_id=c.id
 where a.identity_issuer=p_issuer and a.identity_subject=p_subject and a.status='goedgekeurd'
 and p_email is not null and length(p_email) between 1 and 254 and p_email=lower(btrim(p_email)) and p_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
 and lower(btrim(c.email))=p_email
 and bito_portal_private.normalize_legal_source(r.vestigingsadres)<>''
 and bito_portal_private.normalize_legal_source(r.vestigingspostcode)<>''
 and bito_portal_private.normalize_legal_source(r.vestigingsplaats)<>''
 and not exists(select 1 from (values
 ('naam',r.bedrijfsnaam),('registratienummer',r.kvk_nummer),('adres',r.vestigingsadres||' '||r.vestigingspostcode||' '||r.vestigingsplaats),('land',r.vestigingsland),('vertegenwoordiger',c.naam)
 ) x(k,v) where bito_portal_private.normalize_legal_source(x.v)='' or bito_portal_private.normalize_legal_source(x.v) is distinct from bito_portal_private.normalize_legal_source(b.verified_party->>x.k))
 )
$access$;
grant create on schema bito_portal_private to portal_ci_live_access_executor;
alter function bito_portal_private.runtime_live_access(text,text,text) owner to portal_ci_live_access_executor;
revoke create on schema bito_portal_private from portal_ci_live_access_executor;
revoke all on function bito_portal_private.runtime_live_access(text,text,text) from public,anon,authenticated,service_role;
grant execute on function bito_portal_private.runtime_live_access(text,text,text) to portal_ci_live_access_worker;
commit;
 then return '[]'::jsonb;end if;
 return coalesce((select jsonb_agg(q.item order by q.id) from (
 select c.id,jsonb_build_object('relatieId',r.id,'contactpersoonId',c.id,'label',left(r.bedrijfsnaam||' — '||c.naam,500)) item
 from public.relatie_contactpersonen c join public.relaties r on r.id=c.relatie_id and r.soft_deleted_at is null
 where c.portal_ci_actief and lower(trim(c.email))=p_email and nullif(trim(c.naam),'') is not null and nullif(trim(r.bedrijfsnaam),'') is not null order by c.id limit 11) q),'[]'::jsonb);
end $contacts$;
revoke select(label) on public.relaties,public.relatie_contactpersonen from portal_ci_inbox_executor;
-- Dedicated read-only live access port. No registration or mutation grants.
create role portal_ci_live_access_executor nologin noinherit nobypassrls;
create role portal_ci_live_access_worker nologin noinherit nobypassrls;
grant usage on schema public,bito_portal_private to portal_ci_live_access_executor;
grant usage on schema bito_portal_private to portal_ci_live_access_worker;
grant select on bito_portal_private.accounts,bito_portal_private.settings,bito_portal_private.onboarding_nda_bindings to portal_ci_live_access_executor;
grant select(id,bedrijfsnaam,kvk_nummer,vestigingsadres,vestigingspostcode,vestigingsplaats,vestigingsland,soft_deleted_at) on public.relaties to portal_ci_live_access_executor;
grant select(id,relatie_id,naam,email,portal_ci_actief) on public.relatie_contactpersonen to portal_ci_live_access_executor;
create policy live_access_accounts on bito_portal_private.accounts for select to portal_ci_live_access_executor using(true);
create policy live_access_settings on bito_portal_private.settings for select to portal_ci_live_access_executor using(true);
create policy live_access_bindings on bito_portal_private.onboarding_nda_bindings for select to portal_ci_live_access_executor using(true);
create policy live_access_relations on public.relaties for select to portal_ci_live_access_executor using(true);
create policy live_access_contacts on public.relatie_contactpersonen for select to portal_ci_live_access_executor using(true);
grant execute on function bito_portal_private.normalize_legal_source(text) to portal_ci_live_access_executor;
create function bito_portal_private.runtime_live_access(p_issuer text,p_subject text,p_email text)
returns boolean language sql stable security definer set search_path='' as $access$
 select exists(
 select 1 from bito_portal_private.accounts a
 join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=a.identity_issuer
 join public.relaties r on r.id=a.relatie_id and r.soft_deleted_at is null
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and c.portal_ci_actief
 join lateral(select b.relation_id,b.contact_id,b.verified_party from bito_portal_private.onboarding_nda_bindings b where b.account_id=a.id order by b.approved_revision desc limit 1) b on b.relation_id=r.id and b.contact_id=c.id
 where a.identity_issuer=p_issuer and a.identity_subject=p_subject and a.status='goedgekeurd'
 and p_email is not null and length(p_email) between 1 and 254 and p_email=lower(btrim(p_email)) and p_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
 and lower(btrim(c.email))=p_email
 and not exists(select 1 from (values
 ('naam',r.bedrijfsnaam),('registratienummer',r.kvk_nummer),('adres',r.vestigingsadres||' '||r.vestigingspostcode||' '||r.vestigingsplaats),('land',r.vestigingsland),('vertegenwoordiger',c.naam)
 ) x(k,v) where bito_portal_private.normalize_legal_source(x.v)='' or bito_portal_private.normalize_legal_source(x.v) is distinct from bito_portal_private.normalize_legal_source(b.verified_party->>x.k))
 )
$access$;
grant create on schema bito_portal_private to portal_ci_live_access_executor;
alter function bito_portal_private.runtime_live_access(text,text,text) owner to portal_ci_live_access_executor;
revoke create on schema bito_portal_private from portal_ci_live_access_executor;
revoke all on function bito_portal_private.runtime_live_access(text,text,text) from public,anon,authenticated,service_role;
grant execute on function bito_portal_private.runtime_live_access(text,text,text) to portal_ci_live_access_worker;
commit;
