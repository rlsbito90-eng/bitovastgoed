-- Disposable staging concept, not a production migration.
-- The caller must be a trusted backend after real token/identity verification.
-- No API exposure or browser grants. Invoker requires separate reviewed privileges.
begin;
create function bito_portal_private.registreer_account(p_issuer text,p_subject text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
 if not exists(select 1 from bito_portal_private.settings where singleton and enabled) then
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
 select * into a from bito_portal_private.accounts where id=p_account for update;
 if not found or a.revision is distinct from p_revision then return false; end if;
 case p_action
  when 'goedkeuren' then
   if a.status<>'in_beoordeling' or p_verified is distinct from true
     or not exists(select 1 from public.relatie_contactpersonen where id=p_contact and relatie_id=p_relation) then
    return false;
   end if;
   -- The actual CRM active-contact predicate must be reconciled before migration.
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
commit;
