\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- First renewal increment: immutable offer snapshot only. Never grants access.
-- Unchanged scope and terms only; any changed conditions require a new review
-- workflow. Dates are fixed before asking the seller to agree.
create table bito_portal_private.mandate_renewal_proposals(
 id uuid primary key default gen_random_uuid(),
 predecessor_id uuid not null references bito_portal_private.exclusive_mandates(id),
 object_id uuid not null references public.objecten(id),
 party_id uuid not null references public.relaties(id),
 contact_id uuid not null references public.relatie_contactpersonen(id),
 recipient_email text not null,
 snapshot jsonb not null, snapshot_hash text not null check(snapshot_hash ~ '^[0-9a-f]{64}$'),
 starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at),
 expires_at timestamptz not null check(expires_at<=starts_at),
 created_by uuid not null references auth.users(id),created_at timestamptz not null default now(),
 check(expires_at>created_at)
);
alter table bito_portal_private.mandate_renewal_proposals enable row level security;
grant select,insert on bito_portal_private.mandate_renewal_proposals to portal_ci_mandate_executor;
create policy renewal_proposals_read on bito_portal_private.mandate_renewal_proposals for select to portal_ci_mandate_executor using(true);
create policy renewal_proposals_insert on bito_portal_private.mandate_renewal_proposals for insert to portal_ci_mandate_executor with check(true);
create function bito_portal_private.prepare_mandate_renewal(p_actor uuid,p_object uuid,p_expected uuid,p_contact uuid,p_days integer,p_start_date date default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m bito_portal_private.exclusive_mandates%rowtype; s bito_portal_private.seller_permissions%rowtype; p bito_portal_private.mandate_renewal_proposals%rowtype; mail text; contact_label text; party_label text; new_start timestamptz; new_end timestamptz; expires timestamptz; v jsonb;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_days is null or p_days not in (14,30,45,60,90) then raise exception 'invalid_duration';end if;
 perform 1 from bito_portal_private.publications where object_id=p_object for update;
 perform pg_advisory_xact_lock(hashtextextended(p_object::text,739127));
 select * into m from bito_portal_private.exclusive_mandates where object_id=p_object and revoked_at is null;
 if not found or m.id is distinct from p_expected or m.first_release_at is null or m.first_release_at>now() or m.ends_at<=now() then raise exception 'active_mandate_required';end if;
 select * into s from bito_portal_private.seller_permissions where id=m.permission_id and object_id=m.object_id and party_id=m.party_id and revoked_at is null and (expires_at is null or expires_at>now());
 if not found then raise exception 'current_seller_consent_required';end if;
 select lower(trim(c.email)),coalesce(nullif(c.label,''),'Contactpersoon'),coalesce(nullif(r.label,''),'Relatie') into mail,contact_label,party_label from public.relatie_contactpersonen c join public.relaties r on r.id=c.relatie_id where c.id=p_contact and r.id=m.party_id;
 if mail is null or not bito_portal_private.invite_contact_valid(p_object,m.party_id,p_contact,mail) then raise exception 'party_not_available';end if;
 new_start:=coalesce(p_start_date::timestamp at time zone 'Europe/Amsterdam',m.ends_at);
 if new_start<m.ends_at then raise exception 'renewal_start_overlaps';end if;
 if new_start>m.ends_at+interval '90 days' then raise exception 'renewal_start_too_far';end if;
 new_end:=((new_start at time zone 'Europe/Amsterdam')+make_interval(days=>p_days)) at time zone 'Europe/Amsterdam';
 expires:=least(now()+interval '7 days',m.ends_at);
 if s.expires_at is not null and s.expires_at<new_end then raise exception 'permission_duration_insufficient';end if;
 v:=jsonb_build_object('type','verlenging','partij',party_label,'contact',contact_label,'huidigMandaat',m.id,'huidigEinde',m.ends_at,'startwijze',case when p_start_date is null then 'aansluitend' else 'handmatig' end,'start',new_start,'einde',new_end,'dagen',p_days,'vorm',m.scope,'nawerkingMaanden',m.tail_months,'tekst',m.terms,'uitzonderingen',m.exceptions,'niveau',s.audience,'locatie',s.location_scope,'media',jsonb_build_object('fotos',s.allow_images,'documenten',s.allow_documents));
 -- One immutable pending offer per predecessor. No silent supersession.
 select * into p from bito_portal_private.mandate_renewal_proposals where predecessor_id=m.id and expires_at>now() order by created_at desc,id desc limit 1;
 if found then
  if p.snapshot is distinct from v or p.contact_id is distinct from p_contact or p.recipient_email is distinct from mail then raise exception 'active_renewal_proposal_exists';end if;
 else
  insert into bito_portal_private.mandate_renewal_proposals(predecessor_id,object_id,party_id,contact_id,recipient_email,snapshot,snapshot_hash,starts_at,ends_at,expires_at,created_by)
  values(m.id,p_object,m.party_id,p_contact,mail,v,encode(sha256(convert_to(v::text,'UTF8')),'hex'),new_start,new_end,expires,p_actor) returning * into p;
 end if;
 return jsonb_build_object('id',p.id,'status','voorbereid','voorwaarden',p.snapshot,'hash',p.snapshot_hash,'geldigTot',p.expires_at,'aangemaaktOp',p.created_at);
end $$;
grant create on schema bito_portal_private to portal_ci_mandate_executor;
alter function bito_portal_private.prepare_mandate_renewal(uuid,uuid,uuid,uuid,integer,date) owner to portal_ci_mandate_executor;
revoke create on schema bito_portal_private from portal_ci_mandate_executor;
revoke all on function bito_portal_private.prepare_mandate_renewal(uuid,uuid,uuid,uuid,integer,date) from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_agreement_user,portal_ci_mandate_link_user;
grant execute on function bito_portal_private.prepare_mandate_renewal(uuid,uuid,uuid,uuid,integer,date) to portal_ci_internal_publication;
commit;
