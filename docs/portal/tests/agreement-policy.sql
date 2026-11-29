\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- Isolated first foundation, not yet attached to existing offer endpoints.
-- Each release has an immutable explicit policy; no row is not a waiver.
create table bito_portal_private.agreement_policies(
 publication_id uuid not null,revision integer not null,
 nda_required boolean not null,nda_text text,
 fee_required boolean not null,fee_text text,fee_actions text[] not null,
 configured_by uuid not null references auth.users(id),configured_at timestamptz not null default now(),
 primary key(publication_id,revision),
 foreign key(publication_id,revision) references bito_portal_private.publication_versions(publication_id,revision),
 check((not nda_required and nda_text is null) or (nda_required and nda_text is not null and length(trim(nda_text)) between 1 and 12000)),
 check((not fee_required and fee_text is null and cardinality(fee_actions)=0) or (fee_required and fee_text is not null and length(trim(fee_text)) between 1 and 12000 and fee_actions <@ array['introductie','bezichtiging','bod'] and 'bod'=any(fee_actions) and cardinality(fee_actions) between 1 and 3 and array_position(fee_actions,null) is null))
);
create table bito_portal_private.agreement_acceptances(
 id uuid primary key default gen_random_uuid(),
 publication_id uuid not null,revision integer not null,kind text not null check(kind in ('nda','fee')),
 account_id uuid not null references bito_portal_private.accounts(id),relation_id uuid not null references public.relaties(id),contact_id uuid not null references public.relatie_contactpersonen(id),
 text_hash text not null check(text_hash~'^[0-9a-f]{64}$'),accepted_at timestamptz not null default now(),
 authority_attested boolean not null check(authority_attested),
 foreign key(publication_id,revision) references bito_portal_private.agreement_policies(publication_id,revision),
 unique(publication_id,revision,kind,account_id,relation_id,contact_id)
);
create role portal_ci_agreement_writer nologin noinherit nobypassrls;
create role portal_ci_agreement_user nologin noinherit nobypassrls;
create role portal_ci_agreement_executor nologin noinherit nobypassrls;
grant usage on schema bito_portal_private to portal_ci_agreement_writer,portal_ci_agreement_user,portal_ci_agreement_executor;
grant usage on schema public to portal_ci_agreement_executor;
grant select(user_id,role) on public.user_roles to portal_ci_agreement_executor;
grant select on bito_portal_private.accounts,bito_portal_private.publications to portal_ci_agreement_executor;
create policy agreement_account_select on bito_portal_private.accounts for select to portal_ci_agreement_executor using(true);
create policy agreement_publication_select on bito_portal_private.publications for select to portal_ci_agreement_executor using(true);
grant execute on function bito_portal_private.runtime_offers(text,text,uuid,uuid,integer) to portal_ci_agreement_executor;
alter table bito_portal_private.agreement_policies enable row level security;
alter table bito_portal_private.agreement_acceptances enable row level security;
revoke all on bito_portal_private.agreement_policies,bito_portal_private.agreement_acceptances from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_internal_publication,portal_ci_agreement_writer,portal_ci_agreement_user;
grant select,insert on bito_portal_private.agreement_policies,bito_portal_private.agreement_acceptances to portal_ci_agreement_executor;
create policy agreement_policy_executor on bito_portal_private.agreement_policies for all to portal_ci_agreement_executor using(true) with check(true);
create policy agreement_accept_executor on bito_portal_private.agreement_acceptances for all to portal_ci_agreement_executor using(true) with check(true);
-- For the isolated fixture only: set explicit policy once for exact release.
-- Production must configure in draft and pin atomically at release.
create function bito_portal_private.configure_agreement_policy(p_actor uuid,p_id uuid,p_revision integer,p_nda boolean,p_nda_text text,p_fee boolean,p_fee_text text,p_actions text[])
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if not exists(select 1 from bito_portal_private.publications p where p.id=p_id and p.status='gepubliceerd' and p.released_revision=p_revision) then raise exception 'publication_revision_conflict';end if;
 if p_actions is null or cardinality(p_actions)<>(select count(distinct x) from unnest(p_actions) x) then raise exception 'invalid_fee_actions';end if;
 insert into bito_portal_private.agreement_policies(publication_id,revision,nda_required,nda_text,fee_required,fee_text,fee_actions,configured_by) values(p_id,p_revision,p_nda,p_nda_text,p_fee,p_fee_text,p_actions,p_actor);
 return true;
end $$;
-- Verified issuer/subject supplied by trusted backend only. Existing offer
-- authorization is checked BEFORE disclosure or acceptance; no raw account IDs.
create function bito_portal_private.agreement_status(p_issuer text,p_subject text,p_id uuid,p_revision integer,p_action text)
returns text language plpgsql stable security definer set search_path='' as $$
declare a bito_portal_private.accounts%rowtype; p bito_portal_private.agreement_policies%rowtype;
begin
 if p_id is null or p_revision is null or p_action is null or p_action not in ('detail','media','brochure','interesse','introductie','bezichtiging','bod') then return 'geen_toegang';end if;
 if not exists(select 1 from bito_portal_private.runtime_offers(p_issuer,p_subject,null,p_id,1) o where o.id=p_id and o.revision=p_revision) then return 'geen_toegang';end if;
 select * into a from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject;
 select * into p from bito_portal_private.agreement_policies where publication_id=p_id and revision=p_revision;
 if not found then return 'niet_ingesteld';end if;
 if p.nda_required and not exists(select 1 from bito_portal_private.agreement_acceptances e where e.publication_id=p_id and e.revision=p_revision and e.kind='nda' and e.account_id=a.id and e.relation_id=a.relatie_id and e.contact_id=a.contactpersoon_id) then return 'nda_verplicht';end if;
 if p.fee_required and p_action=any(p.fee_actions) and not exists(select 1 from bito_portal_private.agreement_acceptances e where e.publication_id=p_id and e.revision=p_revision and e.kind='fee' and e.account_id=a.id and e.relation_id=a.relatie_id and e.contact_id=a.contactpersoon_id) then return 'fee_verplicht';end if;
 return 'toegestaan';
end $$;
create function bito_portal_private.agreement_terms(p_issuer text,p_subject text,p_id uuid,p_revision integer,p_kind text)
returns table(tekst text,hash text) language plpgsql stable security definer set search_path='' as $$
declare p bito_portal_private.agreement_policies%rowtype; t text;
begin
 if p_kind is null or p_kind not in ('nda','fee') or bito_portal_private.agreement_status(p_issuer,p_subject,p_id,p_revision,'detail') in ('geen_toegang','niet_ingesteld') then return;end if;
 if p_kind='fee' and bito_portal_private.agreement_status(p_issuer,p_subject,p_id,p_revision,'detail')<>'toegestaan' then return;end if;
 select * into p from bito_portal_private.agreement_policies where publication_id=p_id and revision=p_revision;
 t:=case when p_kind='nda' and p.nda_required then p.nda_text when p_kind='fee' and p.fee_required then p.fee_text else null end;
 if t is not null then return query select t,encode(sha256(convert_to(t,'UTF8')),'hex');end if;
end $$;
create function bito_portal_private.accept_agreement(p_issuer text,p_subject text,p_id uuid,p_revision integer,p_kind text,p_hash text,p_authority boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare a bito_portal_private.accounts%rowtype; h text; result uuid;
begin
 if p_authority is distinct from true then raise exception 'authority_required';end if;
 select t.hash into h from bito_portal_private.agreement_terms(p_issuer,p_subject,p_id,p_revision,p_kind) t;
 if h is null or h is distinct from p_hash then raise exception 'terms_not_available';end if;
 select * into strict a from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject and status='goedgekeurd';
 insert into bito_portal_private.agreement_acceptances(publication_id,revision,kind,account_id,relation_id,contact_id,text_hash,authority_attested)
 values(p_id,p_revision,p_kind,a.id,a.relatie_id,a.contactpersoon_id,h,true) on conflict do nothing returning id into result;
 if result is null then select id into result from bito_portal_private.agreement_acceptances where publication_id=p_id and revision=p_revision and kind=p_kind and account_id=a.id and relation_id=a.relatie_id and contact_id=a.contactpersoon_id;end if;
 return result;
end $$;
grant create on schema bito_portal_private to portal_ci_agreement_executor;
alter function bito_portal_private.configure_agreement_policy(uuid,uuid,integer,boolean,text,boolean,text,text[]) owner to portal_ci_agreement_executor;
alter function bito_portal_private.agreement_status(text,text,uuid,integer,text) owner to portal_ci_agreement_executor;
alter function bito_portal_private.agreement_terms(text,text,uuid,integer,text) owner to portal_ci_agreement_executor;
alter function bito_portal_private.accept_agreement(text,text,uuid,integer,text,text,boolean) owner to portal_ci_agreement_executor;
revoke create on schema bito_portal_private from portal_ci_agreement_executor;
revoke all on function bito_portal_private.configure_agreement_policy(uuid,uuid,integer,boolean,text,boolean,text,text[]),bito_portal_private.agreement_status(text,text,uuid,integer,text),bito_portal_private.agreement_terms(text,text,uuid,integer,text),bito_portal_private.accept_agreement(text,text,uuid,integer,text,text,boolean) from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_internal_publication;
grant execute on function bito_portal_private.configure_agreement_policy(uuid,uuid,integer,boolean,text,boolean,text,text[]) to portal_ci_agreement_writer;
grant execute on function bito_portal_private.agreement_status(text,text,uuid,integer,text),bito_portal_private.agreement_terms(text,text,uuid,integer,text),bito_portal_private.accept_agreement(text,text,uuid,integer,text,text,boolean) to portal_ci_agreement_user;
commit;
