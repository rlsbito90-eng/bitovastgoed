\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
create table bito_portal_private.mandate_invites(
 id uuid primary key default gen_random_uuid(),object_id uuid not null references public.objecten(id),party_id uuid not null references public.relaties(id),contact_id uuid not null references public.relatie_contactpersonen(id),recipient_email text not null,
 expected_mandate uuid references bito_portal_private.exclusive_mandates(id),token_hash text not null unique check(token_hash ~ '^[0-9a-f]{64}$'),snapshot jsonb not null,terms_hash text not null check(terms_hash ~ '^[0-9a-f]{64}$'),
 created_by uuid not null references auth.users(id),created_at timestamptz not null default now(),expires_at timestamptz not null,accepted_at timestamptz,signer_name text,
 revoked_at timestamptz,revoked_by uuid references auth.users(id),mandate_id uuid unique references bito_portal_private.exclusive_mandates(id),reviewed_by uuid references auth.users(id),reviewed_at timestamptz,
 check((accepted_at is null)=(signer_name is null)),check((revoked_at is null)=(revoked_by is null)),check((mandate_id is null)=(reviewed_by is null) and (mandate_id is null)=(reviewed_at is null))
);
alter table bito_portal_private.mandate_invites enable row level security;
grant select,insert on bito_portal_private.mandate_invites to portal_ci_mandate_executor;
grant update(revoked_at,revoked_by,mandate_id,reviewed_at,reviewed_by) on bito_portal_private.mandate_invites to portal_ci_mandate_executor;
create policy mandate_invites_staff on bito_portal_private.mandate_invites for all to portal_ci_mandate_executor using(true) with check(true);
grant select(id,label,relatie_id,email,portal_ci_actief) on public.relatie_contactpersonen to portal_ci_mandate_executor;
create policy mandate_invite_contact on public.relatie_contactpersonen for select to portal_ci_mandate_executor using(true);
create function bito_portal_private.invite_contact_valid(o uuid,r uuid,c uuid,email_address text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.objecten x join public.relaties y on y.id=r and y.soft_deleted_at is null join public.relatie_contactpersonen z on z.id=c and z.relatie_id=r and z.portal_ci_actief and lower(trim(z.email))=email_address where x.id=o and r in (x.eigenaar_relatie_id,x.verkoper_relatie_id,x.aanbieder_relatie_id)) and bito_portal_private.crm_object_available(o)
$$;
create function bito_portal_private.runtime_mandate_invites(p_actor uuid,p_cmd jsonb,p_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o uuid; r uuid;c uuid; expected uuid; act text; invite bito_portal_private.mandate_invites%rowtype; m bito_portal_private.exclusive_mandates%rowtype; p bito_portal_private.publications%rowtype; v jsonb; mail text; party_label text; contact_label text; expiry timestamptz; new_m uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>65536 then raise exception 'invalid_command';end if;
 o:=(p_cmd->>'objectId')::uuid;act:=p_cmd->>'actie';
 if o is null or not exists(select 1 from public.objecten where id=o) then raise exception 'object_scope_denied';end if;
 select * into p from bito_portal_private.publications where object_id=o for update;
 perform pg_advisory_xact_lock(hashtextextended(o::text,739127));
 if act='uitnodigen' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>7 or p_cmd->'gecontroleerd' is distinct from 'true'::jsonb or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p.status='gepubliceerd' then raise exception 'invalid_command';end if;
  r:=(p_cmd->>'partijId')::uuid;c:=(p_cmd->>'contactId')::uuid;expected:=(p_cmd->>'expectedMandate')::uuid;v:=p_cmd->'voorwaarden';
  select lower(trim(x.email)),coalesce(nullif(y.label,''),'Relatie'),coalesce(nullif(x.label,''),'Contactpersoon') into mail,party_label,contact_label from public.relatie_contactpersonen x join public.relaties y on y.id=x.relatie_id where x.id=c and y.id=r;
  if mail is null or mail !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or not bito_portal_private.invite_contact_valid(o,r,c,mail) then raise exception 'party_not_available';end if;
  select * into m from bito_portal_private.exclusive_mandates where object_id=o order by registered_at desc,id desc limit 1;
  if m.id is distinct from expected then raise exception 'mandate_revision_conflict';end if;
  if m.id is not null and m.revoked_at is null and ((m.first_release_at is null and (m.publish_by is null or m.publish_by>now())) or m.ends_at>now()) then raise exception 'active_mandate_exists';end if;
  if exists(select 1 from bito_portal_private.mandate_invites i where i.object_id=o and i.revoked_at is null and i.mandate_id is null and (i.accepted_at is not null or i.expires_at>now())) then raise exception 'active_invite_exists';end if;
  if jsonb_typeof(v) is distinct from 'object' or (select count(*) from jsonb_object_keys(v))<>10 or not(v ?& array['object','vorm','dagen','nawerkingMaanden','uiterlijkPubliceren','tekst','uitzonderingen','niveau','locatie','media']) or coalesce(length(trim(v->>'object')),0) not between 1 and 250 or coalesce(length(trim(v->>'tekst')),0) not between 1 and 12000 or coalesce(length(v->>'uitzonderingen'),3001)>3000 or coalesce(v->>'vorm','') not in ('publicatie','volledig') or coalesce(v->>'dagen','') not in ('14','30','45','60','90') or coalesce(v->>'nawerkingMaanden','') !~ '^([0-9]|1[012])$' or coalesce(v->>'niveau','') not in ('besloten','geselecteerd','vertrouwelijk') or coalesce(v->>'locatie','') not in ('verborgen','regio','plaats','adres') or jsonb_typeof(v->'media') is distinct from 'object' or jsonb_typeof(v->'media'->'fotos') is distinct from 'boolean' or jsonb_typeof(v->'media'->'documenten') is distinct from 'boolean' then raise exception 'invalid_command';end if;
  if (select count(*) from jsonb_object_keys(v->'media'))<>2 then raise exception 'invalid_command';end if;
  if v->'uiterlijkPubliceren' is distinct from 'null'::jsonb and coalesce(v->>'uiterlijkPubliceren','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'invalid_command';end if;
  expiry:=least(now()+interval '7 days',(((v->>'uiterlijkPubliceren')::date+1)::timestamp at time zone 'Europe/Amsterdam'));
  if expiry<=now() or (v->>'uiterlijkPubliceren')::date>(now() at time zone 'Europe/Amsterdam')::date+89 then raise exception 'invalid_command';end if;
  v:=v||jsonb_build_object('partij',party_label,'contact',contact_label);
  insert into bito_portal_private.mandate_invites(object_id,party_id,contact_id,recipient_email,expected_mandate,token_hash,snapshot,terms_hash,created_by,expires_at)
  values(o,r,c,mail,expected,p_hash,v,encode(sha256(convert_to(v::text,'UTF8')),'hex'),p_actor,expiry);
 elsif act in ('intrekken','beoordelen') then
  select * into invite from bito_portal_private.mandate_invites where id=(p_cmd->>'inviteId')::uuid and object_id=o for update;
  if not found or invite.revoked_at is not null or invite.mandate_id is not null then raise exception 'object_scope_denied';end if;
  if act='intrekken' then update bito_portal_private.mandate_invites set revoked_at=now(),revoked_by=p_actor where id=invite.id;
  else
   if p_cmd->'bevoegdheidGecontroleerd' is distinct from 'true'::jsonb or invite.accepted_at is null or invite.terms_hash is distinct from p_cmd->>'hash' or not bito_portal_private.invite_contact_valid(o,invite.party_id,invite.contact_id,invite.recipient_email) then raise exception 'written_mandate_required';end if;
   v:=invite.snapshot;
   new_m:=bito_portal_private.runtime_mandate_command(p_actor,o,jsonb_build_object('actie','mandaat_registreren','objectId',o,'expectedMandate',invite.expected_mandate,'partijId',invite.party_id,'vorm',v->'vorm','dagen',v->'dagen','nawerkingMaanden',v->'nawerkingMaanden','akkoordOp',to_char(invite.accepted_at at time zone 'Europe/Amsterdam','YYYY-MM-DD"T"HH24:MI'),'uiterlijkPubliceren',v->'uiterlijkPubliceren','tekst',v->'tekst','uitzonderingen',v->'uitzonderingen','bewijs','Bito Connect digitaal akkoord '||invite.id::text,'kanaal','overeenkomst','niveau',v->'niveau','locatie',v->'locatie','media',v->'media','gecontroleerd',true));
   update bito_portal_private.mandate_invites set mandate_id=new_m,reviewed_by=p_actor,reviewed_at=now() where id=invite.id;
  end if;
 elsif act is distinct from 'lezen' then raise exception 'invalid_command';end if;
 return jsonb_build_object('ok',true,'objectId',o,'contacten',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'partijId',x.relatie_id,'label',coalesce(nullif(x.label,''),'Contactpersoon'),'email',lower(trim(x.email))) order by x.label,x.id) from (select z.* from public.relatie_contactpersonen z where z.email is not null and lower(trim(z.email)) ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' and bito_portal_private.invite_contact_valid(o,z.relatie_id,z.id,lower(trim(z.email))) order by z.label,z.id limit 100) x),'[]'::jsonb),
 'uitnodigingen',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'status',case when i.mandate_id is not null then 'goedgekeurd' when i.revoked_at is not null then 'ingetrokken' when i.accepted_at is not null then 'ontvangen' when i.expires_at<=now() then 'verlopen' else 'open' end,'voorwaarden',i.snapshot,'hash',i.terms_hash,'geldigTot',i.expires_at,'naam',i.signer_name,'ontvangenOp',i.accepted_at,'mandaatId',i.mandate_id) order by i.created_at desc,i.id desc) from (select * from bito_portal_private.mandate_invites where object_id=o order by created_at desc,id desc limit 20) i),'[]'::jsonb));
end $$;
-- Separate seller role: only the capability hash, never raw CRM access.
create role portal_ci_mandate_link_executor nologin noinherit nobypassrls;
create role portal_ci_mandate_link_user login noinherit nobypassrls password 'fixture_mandate_link_only';
grant usage on schema bito_portal_private to portal_ci_mandate_link_executor,portal_ci_mandate_link_user;
grant select on bito_portal_private.mandate_invites to portal_ci_mandate_link_executor;
grant update(accepted_at,signer_name) on bito_portal_private.mandate_invites to portal_ci_mandate_link_executor;
create policy mandate_link_read on bito_portal_private.mandate_invites for select to portal_ci_mandate_link_executor using(true);
create policy mandate_link_accept on bito_portal_private.mandate_invites for update to portal_ci_mandate_link_executor using(true) with check(true);
create function bito_portal_private.runtime_seller_mandate_link(p_hash text,p_cmd jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare i bito_portal_private.mandate_invites%rowtype; act text;
begin
 if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>4096 then raise exception 'link_not_available';end if;
 select * into i from bito_portal_private.mandate_invites where token_hash=p_hash for update;
 if not found or i.revoked_at is not null or i.expires_at<=now() or not bito_portal_private.invite_contact_valid(i.object_id,i.party_id,i.contact_id,i.recipient_email) then raise exception 'link_not_available';end if;
 act:=p_cmd->>'actie';
 if act='lezen' and (select count(*) from jsonb_object_keys(p_cmd))=1 then
  if i.accepted_at is not null then return jsonb_build_object('ok',true,'status','ontvangen','bewijs',i.id,'datum',i.accepted_at);end if;
  return jsonb_build_object('ok',true,'status','open','voorwaarden',i.snapshot,'hash',i.terms_hash,'geldigTot',i.expires_at);
 end if;
 if act is distinct from 'bevestigen' or (select count(*) from jsonb_object_keys(p_cmd))<>5 or p_cmd->'bevoegd' is distinct from 'true'::jsonb or p_cmd->'akkoord' is distinct from 'true'::jsonb or p_cmd->>'hash' is distinct from i.terms_hash or coalesce(length(trim(p_cmd->>'naam')),0) not between 2 and 160 then raise exception 'link_not_available';end if;
 if i.accepted_at is null then update bito_portal_private.mandate_invites set accepted_at=now(),signer_name=trim(p_cmd->>'naam') where id=i.id returning * into i;
 elsif i.signer_name is distinct from trim(p_cmd->>'naam') then raise exception 'link_not_available';end if;
 return jsonb_build_object('ok',true,'status','ontvangen','bewijs',i.id,'datum',i.accepted_at);
end $$;
grant create on schema bito_portal_private to portal_ci_mandate_executor,portal_ci_mandate_link_executor;
alter function bito_portal_private.invite_contact_valid(uuid,uuid,uuid,text) owner to portal_ci_mandate_executor;
alter function bito_portal_private.runtime_mandate_invites(uuid,jsonb,text) owner to portal_ci_mandate_executor;
alter function bito_portal_private.runtime_seller_mandate_link(text,jsonb) owner to portal_ci_mandate_link_executor;
revoke create on schema bito_portal_private from portal_ci_mandate_executor,portal_ci_mandate_link_executor;
revoke all on function bito_portal_private.invite_contact_valid(uuid,uuid,uuid,text),bito_portal_private.runtime_mandate_invites(uuid,jsonb,text),bito_portal_private.runtime_seller_mandate_link(text,jsonb) from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_agreement_user,portal_ci_internal_publication,portal_ci_mandate_link_user;
grant execute on function bito_portal_private.invite_contact_valid(uuid,uuid,uuid,text) to portal_ci_mandate_link_executor;
grant execute on function bito_portal_private.runtime_mandate_invites(uuid,jsonb,text) to portal_ci_internal_publication;
grant execute on function bito_portal_private.runtime_seller_mandate_link(text,jsonb) to portal_ci_mandate_link_user;
commit;
