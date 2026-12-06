-- Review-only fresh account lifecycle; no operational roles or credentials.
create function bito_portal_private.registreer_account(p_issuer text,p_subject text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
 if not exists(select 1 from bito_portal_private.settings where singleton and enabled and external_issuer=p_issuer) then
  raise exception 'portal_disabled' using errcode='42501';
 end if;
 insert into bito_portal_private.accounts(identity_issuer,identity_subject)
 values(p_issuer,p_subject) on conflict(identity_issuer,identity_subject) do nothing returning id into v_id;
 if v_id is not null then
  insert into bito_portal_private.access_events(account_id,event_type,account_revision,new_status)
  values(v_id,'aanvraag',0,'in_beoordeling');
 else
  select id into strict v_id from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject;
 end if;
 return v_id;
end $$;
revoke all on function bito_portal_private.registreer_account(text,text) from public,anon,authenticated,service_role;

create function bito_portal_private.beoordeel_account(
 p_actor uuid,p_account uuid,p_revision integer,p_action text,
 p_relation uuid default null,p_contact uuid default null,p_verified boolean default false
) returns boolean language plpgsql security invoker set search_path='' as $$
declare a bito_portal_private.accounts%rowtype; v_status text; v_event text;
begin
 -- p_actor and p_verified must be derived by the trusted server, never browser input.
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then
  raise exception 'no_admin' using errcode='42501';
 end if;
 -- Serialize with onboarding evidence, approval and reactivation.
 perform pg_advisory_xact_lock(739128,1);
 select * into a from bito_portal_private.accounts where id=p_account and identity_issuer=(select external_issuer from bito_portal_private.settings where singleton) for update;
 if not found or a.revision is distinct from p_revision or a.revision>=2147483647 then return false; end if;
 case p_action
  when 'goedkeuren' then
   if a.status<>'in_beoordeling' or p_verified is distinct from true
     or not bito_portal_private.contact_is_current(p_relation,p_contact) then
    return false;
   end if;
   v_status:='goedgekeurd';v_event:='goedgekeurd';
  when 'afwijzen' then
   if a.status<>'in_beoordeling' then return false; end if;
   v_status:='afgewezen';v_event:='afgewezen';
  when 'opschorten' then
   if a.status<>'goedgekeurd' then return false; end if;
   v_status:='opgeschort';v_event:='opgeschort';
  when 'herbeoordelen' then
   if a.status not in ('opgeschort','afgewezen') then return false; end if;
   v_status:='in_beoordeling';v_event:='herbeoordelen';
  when 'intrekken' then
   if a.status='ingetrokken' then return false; end if;
   v_status:='ingetrokken';v_event:='ingetrokken';
  else return false;
 end case;
 update bito_portal_private.accounts set status=v_status,revision=a.revision+1,updated_at=now(),
  relatie_id=case when p_action='goedkeuren' then p_relation else a.relatie_id end,
  contactpersoon_id=case when p_action='goedkeuren' then p_contact else a.contactpersoon_id end,
  approved_by=case when p_action='goedkeuren' then p_actor else null end,
  approved_at=case when p_action='goedkeuren' then now() else null end
 where id=a.id and revision=a.revision;
 if not found then return false; end if;
 insert into bito_portal_private.access_events(account_id,actor_user_id,event_type,account_revision,previous_status,new_status)
 values(a.id,p_actor,v_event,a.revision+1,a.status,v_status);
 return true;
end $$;
revoke all on function bito_portal_private.beoordeel_account(uuid,uuid,integer,text,uuid,uuid,boolean) from public,anon,authenticated,service_role;

create function bito_portal_private.runtime_inbox_rows(p_actor uuid,p_cursor uuid)
returns jsonb language plpgsql stable set search_path='' as $rows$
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 return coalesce((select jsonb_agg(q.item order by q.id) from (
 select a.id,jsonb_build_object('id',a.id,'status',a.status,'revision',a.revision,'relatieId',a.relatie_id,'contactpersoonId',a.contactpersoon_id,'issuer',a.identity_issuer,'subject',a.identity_subject,'naam',coalesce(nullif(left(o.party->>'naam',200),''),'Investeerder')) item
 from bito_portal_private.accounts a join bito_portal_private.settings s on s.singleton and s.external_issuer=a.identity_issuer
 left join lateral(select e.party from bito_portal_private.onboarding_nda_evidence e where e.account_id=a.id order by e.account_revision desc,e.accepted_at desc,e.id desc limit 1) o on true
 where p_cursor is null or a.id>p_cursor order by a.id limit 21) q),'[]'::jsonb);
end $rows$;

create function bito_portal_private.runtime_inbox_contacts(p_actor uuid,p_account uuid,p_revision integer,p_email text)
returns jsonb language plpgsql stable set search_path='' as $contacts$
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if not exists(select 1 from bito_portal_private.accounts a join bito_portal_private.settings s on s.singleton and s.external_issuer=a.identity_issuer where a.id=p_account and a.revision=p_revision) then raise exception 'onboarding_review_conflict';end if;
 if p_email is null or length(p_email)>254 or p_email<>lower(btrim(p_email)) or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then return '[]'::jsonb;end if;
 return coalesce((select jsonb_agg(q.item order by q.id) from (
 select c.id,jsonb_build_object('relatieId',r.id,'contactpersoonId',c.id,'label',left(r.bedrijfsnaam||' — '||c.naam,500)) item
 from public.relatie_contactpersonen c join public.relaties r on r.id=c.relatie_id and r.soft_deleted_at is null
 where not bito_portal_private.contact_is_blocked(r.id,c.id) and lower(trim(c.email))=p_email and nullif(trim(c.naam),'') is not null and nullif(trim(r.bedrijfsnaam),'') is not null order by c.id limit 11) q),'[]'::jsonb);
end $contacts$;

create function bito_portal_private.runtime_inbox_transition(p_actor uuid,p_account uuid,p_revision integer,p_action text)
returns jsonb language plpgsql set search_path='' as $transition$
declare expected_status text;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_action not in ('afwijzen','opschorten','intrekken','herbeoordelen') or p_action is null or p_revision is null or p_revision<0 or p_revision>=2147483647 then raise exception 'invalid_review';end if;
 if not exists(select 1 from bito_portal_private.accounts a join bito_portal_private.settings s on s.singleton and s.external_issuer=a.identity_issuer where a.id=p_account and a.revision=p_revision) then raise exception 'onboarding_review_conflict';end if;
 if not bito_portal_private.beoordeel_account(p_actor,p_account,p_revision,p_action,null,null,false) then raise exception 'onboarding_review_conflict';end if;
 expected_status:=case p_action when 'afwijzen' then 'afgewezen' when 'opschorten' then 'opgeschort' when 'intrekken' then 'ingetrokken' else 'in_beoordeling' end;
 return jsonb_build_object('ok',true,'accountId',p_account,'revision',p_revision+1,'status',expected_status);
end $transition$;

revoke all on function bito_portal_private.runtime_inbox_rows(uuid,uuid),bito_portal_private.runtime_inbox_contacts(uuid,uuid,integer,text),bito_portal_private.runtime_inbox_transition(uuid,uuid,integer,text) from public,anon,authenticated,service_role;

-- Session lookup is a private, boolean-only entrypoint. A separate restricted
-- NOLOGIN executor is assigned by the closed ACL installation; no direct
-- auth.sessions access is granted to any transport or browser role here.
create function bito_portal_private.runtime_internal_session_exists(p_user uuid,p_session uuid)
returns boolean language sql stable security invoker set search_path='' as $session$
 select exists(select 1 from auth.sessions s where s.id=p_session and s.user_id=p_user and (s.not_after is null or s.not_after>now()))
$session$;
revoke all on function bito_portal_private.runtime_internal_session_exists(uuid,uuid) from public,anon,authenticated,service_role;
