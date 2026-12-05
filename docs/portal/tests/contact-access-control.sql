\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Separate portal access state, scoped to CRM contact membership. The CRM
-- contact model itself has no active flag. The historical CI-only flag remains
-- in earlier fixture predicates and is not a proposed production column.
create table bito_portal_private.contact_access_events(
 relation_id uuid not null,contact_id uuid not null,revision integer not null check(revision>0),
 blocked boolean not null,actor_id uuid not null,reason text not null check(length(btrim(reason)) between 1 and 500),
 created_at timestamptz not null default now(),primary key(relation_id,contact_id,revision)
);
alter table bito_portal_private.contact_access_events enable row level security;
create role portal_ci_contact_control_executor nologin noinherit nobypassrls;
create role portal_ci_contact_control_worker nologin noinherit nobypassrls;
grant usage on schema public,bito_portal_private to portal_ci_contact_control_executor;
grant usage on schema bito_portal_private to portal_ci_contact_control_worker;
grant select on bito_portal_private.contact_access_events,bito_portal_private.accounts,bito_portal_private.settings to portal_ci_contact_control_executor;
grant insert(relation_id,contact_id,revision,blocked,actor_id,reason) on bito_portal_private.contact_access_events to portal_ci_contact_control_executor;
grant select(user_id,role) on public.user_roles to portal_ci_contact_control_executor;
grant select(id,relatie_id) on public.relatie_contactpersonen to portal_ci_contact_control_executor;
grant select(id,soft_deleted_at) on public.relaties to portal_ci_contact_control_executor;
create policy contact_control_events_read on bito_portal_private.contact_access_events for select to portal_ci_contact_control_executor using(true);
create policy contact_control_events_insert on bito_portal_private.contact_access_events for insert to portal_ci_contact_control_executor with check(true);
create policy contact_control_accounts on bito_portal_private.accounts for select to portal_ci_contact_control_executor using(true);
create policy contact_control_settings on bito_portal_private.settings for select to portal_ci_contact_control_executor using(true);
create policy contact_control_contacts on public.relatie_contactpersonen for select to portal_ci_contact_control_executor using(true);
create policy contact_control_relations on public.relaties for select to portal_ci_contact_control_executor using(true);
grant execute on function bito_portal_private.runtime_inbox_transition(uuid,uuid,integer,text) to portal_ci_contact_control_executor;
create function bito_portal_private.contact_is_blocked(p_relation uuid,p_contact uuid)
returns boolean language sql stable security definer set search_path='' as $blocked$
 select coalesce((select blocked from bito_portal_private.contact_access_events where relation_id=p_relation and contact_id=p_contact order by revision desc limit 1),false)
$blocked$;
create function bito_portal_private.runtime_contact_control(p_actor uuid,p_relation uuid,p_contact uuid,p_revision integer,p_blocked boolean,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $control$
declare current_revision integer; current_blocked boolean; a record; suspended integer:=0;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_relation is null or p_contact is null or p_revision is null or p_revision<0 or p_revision>=2147483647 or p_blocked is null or p_reason is null or length(btrim(p_reason)) not between 1 and 500 then raise exception 'invalid_contact_control';end if;
 -- Use the same transaction lock as verified account approval/reactivation.
 perform pg_advisory_xact_lock(739128,1);
 if not exists(select 1 from public.relatie_contactpersonen c join public.relaties r on r.id=c.relatie_id and r.soft_deleted_at is null where c.id=p_contact and r.id=p_relation) then raise exception 'contact_scope_conflict';end if;
 select revision,blocked into current_revision,current_blocked from bito_portal_private.contact_access_events where relation_id=p_relation and contact_id=p_contact order by revision desc limit 1;
 current_revision:=coalesce(current_revision,0);current_blocked:=coalesce(current_blocked,false);
 if p_revision<>current_revision or p_blocked=current_blocked then raise exception 'contact_control_conflict';end if;
 if p_blocked then
  for a in select ac.id,ac.revision from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.test_issuer=ac.identity_issuer where ac.relatie_id=p_relation and ac.contactpersoon_id=p_contact and ac.status='goedgekeurd' order by ac.id loop
   perform bito_portal_private.runtime_inbox_transition(p_actor,a.id,a.revision,'opschorten');
   suspended:=suspended+1;
  end loop;
 elsif exists(select 1 from bito_portal_private.accounts where relatie_id=p_relation and contactpersoon_id=p_contact and status='goedgekeurd') then raise exception 'contact_control_conflict';end if;
 insert into bito_portal_private.contact_access_events(relation_id,contact_id,revision,blocked,actor_id,reason)
 values(p_relation,p_contact,current_revision+1,p_blocked,p_actor,btrim(p_reason));
 -- Removing a contact block does NOT reactivate any account.
 return jsonb_build_object('relatieId',p_relation,'contactpersoonId',p_contact,'revision',current_revision+1,'geblokkeerd',p_blocked,'opgeschort',suspended);
end $control$;
grant create on schema bito_portal_private to portal_ci_contact_control_executor;
alter function bito_portal_private.contact_is_blocked(uuid,uuid) owner to portal_ci_contact_control_executor;
alter function bito_portal_private.runtime_contact_control(uuid,uuid,uuid,integer,boolean,text) owner to portal_ci_contact_control_executor;
revoke create on schema bito_portal_private from portal_ci_contact_control_executor;
revoke all on function bito_portal_private.contact_is_blocked(uuid,uuid),bito_portal_private.runtime_contact_control(uuid,uuid,uuid,integer,boolean,text) from public,anon,authenticated,service_role;
grant execute on function bito_portal_private.contact_is_blocked(uuid,uuid) to portal_ci_live_access_executor,portal_ci_onboarding_review_executor,portal_ci_inbox_executor;
grant execute on function bito_portal_private.runtime_contact_control(uuid,uuid,uuid,integer,boolean,text) to portal_ci_contact_control_worker;
create or replace function bito_portal_private.assert_legal_source(p_relation uuid,p_contact uuid,p_party jsonb,p_email text)
returns void language plpgsql security invoker set search_path='' as $source$
declare r record; c record; actual jsonb; k text;
begin
 if not bito_portal_private.valid_onboarding_party(p_party) or p_email is null or length(p_email)>254 or p_email<>lower(btrim(p_email)) or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'applicant_identity_not_verified';end if;
 -- Lock relation then contact until the enclosing approval transaction ends.
 select x.bedrijfsnaam,x.kvk_nummer,x.vestigingsadres,x.vestigingspostcode,x.vestigingsplaats,x.vestigingsland into r from public.relaties x where x.id=p_relation and x.soft_deleted_at is null for share of x;
 if not found then raise exception 'onboarding_party_conflict';end if;
 select x.naam,x.email into c from public.relatie_contactpersonen x where x.id=p_contact and x.relatie_id=p_relation and x.portal_ci_actief and not bito_portal_private.contact_is_blocked(p_relation,p_contact) for share of x;
 if not found or lower(btrim(coalesce(c.email,''))) is distinct from p_email then raise exception 'onboarding_party_conflict';end if;
 if bito_portal_private.normalize_legal_source(r.vestigingsadres)='' or bito_portal_private.normalize_legal_source(r.vestigingspostcode)='' or bito_portal_private.normalize_legal_source(r.vestigingsplaats)='' then raise exception 'onboarding_party_conflict';end if;
 actual:=jsonb_build_object('naam',r.bedrijfsnaam,'registratienummer',r.kvk_nummer,'adres',r.vestigingsadres||' '||r.vestigingspostcode||' '||r.vestigingsplaats,'land',r.vestigingsland,'vertegenwoordiger',c.naam);
 foreach k in array array['naam','registratienummer','adres','land','vertegenwoordiger'] loop
  if bito_portal_private.normalize_legal_source(actual->>k)='' or bito_portal_private.normalize_legal_source(actual->>k) is distinct from bito_portal_private.normalize_legal_source(p_party->>k) then raise exception 'onboarding_party_conflict';end if;
 end loop;
end $source$;
create or replace function bito_portal_private.runtime_inbox_contacts(p_actor uuid,p_account uuid,p_revision integer,p_email text)
returns jsonb language plpgsql stable security definer set search_path='' as $contacts$
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if not exists(select 1 from bito_portal_private.accounts a join bito_portal_private.settings s on s.singleton and s.test_issuer=a.identity_issuer where a.id=p_account and a.revision=p_revision) then raise exception 'onboarding_review_conflict';end if;
 if p_email is null or length(p_email)>254 or p_email<>lower(btrim(p_email)) or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then return '[]'::jsonb;end if;
 return coalesce((select jsonb_agg(q.item order by q.id) from (
 select c.id,jsonb_build_object('relatieId',r.id,'contactpersoonId',c.id,'label',left(r.bedrijfsnaam||' — '||c.naam,500)) item
 from public.relatie_contactpersonen c join public.relaties r on r.id=c.relatie_id and r.soft_deleted_at is null
 where c.portal_ci_actief and not bito_portal_private.contact_is_blocked(r.id,c.id) and lower(trim(c.email))=p_email and nullif(trim(c.naam),'') is not null and nullif(trim(r.bedrijfsnaam),'') is not null order by c.id limit 11) q),'[]'::jsonb);
end $contacts$;
create or replace function bito_portal_private.runtime_live_access(p_issuer text,p_subject text,p_email text)
returns boolean language sql stable security definer set search_path='' as $access$
 select exists(
 select 1 from bito_portal_private.accounts a
 join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=a.identity_issuer
 join public.relaties r on r.id=a.relatie_id and r.soft_deleted_at is null
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and c.portal_ci_actief and not bito_portal_private.contact_is_blocked(r.id,c.id)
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
create function bito_portal_private.runtime_contact_control_read(p_actor uuid,p_relation uuid,p_contact uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $read$
declare v integer; blocked boolean; n integer;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if not exists(select 1 from public.relatie_contactpersonen c join public.relaties r on r.id=c.relatie_id and r.soft_deleted_at is null where c.id=p_contact and r.id=p_relation) then raise exception 'contact_scope_conflict';end if;
 select revision,e.blocked into v,blocked from bito_portal_private.contact_access_events e where relation_id=p_relation and contact_id=p_contact order by revision desc limit 1;
 select count(*) into n from bito_portal_private.accounts a join bito_portal_private.settings s on s.singleton and s.test_issuer=a.identity_issuer where a.relatie_id=p_relation and a.contactpersoon_id=p_contact and a.status='goedgekeurd';
 return jsonb_build_object('relatieId',p_relation,'contactpersoonId',p_contact,'revision',coalesce(v,0),'geblokkeerd',coalesce(blocked,false),'goedgekeurd',n);
end $read$;
grant create on schema bito_portal_private to portal_ci_contact_control_executor;
alter function bito_portal_private.runtime_contact_control_read(uuid,uuid,uuid) owner to portal_ci_contact_control_executor;
revoke create on schema bito_portal_private from portal_ci_contact_control_executor;
revoke all on function bito_portal_private.runtime_contact_control_read(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function bito_portal_private.runtime_contact_control_read(uuid,uuid,uuid) to portal_ci_contact_control_worker;

commit;
