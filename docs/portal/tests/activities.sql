\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- Append-only, explicit external updates. Never project candidate/CRM bid state.
create table bito_portal_private.activity_progress(
 event_id uuid not null references bito_portal_private.interest_events(id) on delete restrict,
 version integer not null check(version>0),status text not null check(status in ('ontvangen','in_behandeling','contact_volgt','afgesloten')),
 actor_id uuid not null references auth.users(id),shared_at timestamptz not null default now(),
 primary key(event_id,version)
);
alter table bito_portal_private.activity_progress enable row level security;
revoke all on bito_portal_private.activity_progress from public,anon,authenticated,service_role,portal_ci_agreement_user,portal_ci_internal_publication,portal_ci_offer_reader;
grant select,insert on bito_portal_private.activity_progress to portal_ci_followup_executor;
create policy activity_progress_staff_read on bito_portal_private.activity_progress for select to portal_ci_followup_executor using(true);
create policy activity_progress_staff_insert on bito_portal_private.activity_progress for insert to portal_ci_followup_executor with check(true);
create or replace function bito_portal_private.runtime_interest_followups(p_actor uuid,p_cmd jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare obj uuid; rel uuid; ev uuid; act text; cur uuid; items jsonb; n integer; cursor_date timestamptz; expected integer; latest integer; shared text;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>4096 then raise exception 'invalid_command';end if;
 obj:=(p_cmd->>'objectId')::uuid;rel:=(p_cmd->>'relatieId')::uuid;act:=p_cmd->>'actie';
 if obj is null or not exists(select 1 from public.objecten where id=obj) then raise exception 'object_scope_denied';end if;
 if act='interesse_toewijzen' then
  ev:=(p_cmd->>'eventId')::uuid;
  if not exists(select 1 from bito_portal_private.interest_events e join bito_portal_private.publications p on p.id=e.publication_id where e.id=ev and p.object_id=obj and (rel is null or e.relation_id=rel)) then raise exception 'object_scope_denied';end if;
  perform bito_portal_private.link_interest_followup(ev,p_actor);
 elsif act='voortgang_delen' then
  ev:=(p_cmd->>'eventId')::uuid;expected:=(p_cmd->>'verwachteVersie')::integer;shared:=p_cmd->>'status';
  if expected is null or expected<0 or shared is null or shared not in ('ontvangen','in_behandeling','contact_volgt','afgesloten') then raise exception 'invalid_command';end if;
  if not exists(select 1 from bito_portal_private.interest_events e join bito_portal_private.publications p on p.id=e.publication_id where e.id=ev and p.object_id=obj and (rel is null or e.relation_id=rel)) then raise exception 'object_scope_denied';end if;
  perform pg_advisory_xact_lock(hashtextextended(ev::text,739131));
  select coalesce(max(version),0) into latest from bito_portal_private.activity_progress where event_id=ev;
  if latest<>expected then raise exception 'publication_revision_conflict';end if;
  insert into bito_portal_private.activity_progress(event_id,version,status,actor_id) values(ev,latest+1,shared,p_actor);
 elsif act<>'interesse_historie' or act is null then raise exception 'invalid_command';end if;
 cur:=(p_cmd->>'cursor')::uuid;
 if cur is not null then
  select e.received_at into cursor_date from bito_portal_private.interest_events e join bito_portal_private.publications p on p.id=e.publication_id where e.id=cur and p.object_id=obj and (rel is null or e.relation_id=rel);
  if not found then raise exception 'object_scope_denied';end if;
 end if;
 select coalesce(jsonb_agg(x.row order by x.received_at desc,x.id desc),'[]'::jsonb) into items from (
  select e.id,e.received_at,jsonb_build_object('eventId',e.id,'relatieId',e.relation_id,'candidateId',e.candidate_id,'relatie',coalesce(r.label,'Relatie'),'contact',coalesce(c.label,'Contactpersoon'),'revision',e.revision,'datum',to_char(e.received_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'uitkomst',e.outcome,'type',e.kind,'voorkeur',e.viewing_note,'momenten',e.viewing_moments,'gedeeldeStatus',coalesce(g.status,'ontvangen'),'voortgangVersie',coalesce(g.version,0),'taakId',t.id,'taakStatus',case when t.soft_deleted_at is not null then 'verwijderd' else t.status end) row
  from bito_portal_private.interest_events e join bito_portal_private.publications p on p.id=e.publication_id
  left join public.relaties r on r.id=e.relation_id left join public.relatie_contactpersonen c on c.id=e.contact_id
  left join bito_portal_private.interest_followups f on f.event_id=e.id left join public.taken t on t.id=f.task_id
  left join lateral (select version,status from bito_portal_private.activity_progress where event_id=e.id order by version desc limit 1) g on true
  where p.object_id=obj and (rel is null or e.relation_id=rel) and (cur is null or (e.received_at,e.id)<(cursor_date,cur))
  order by e.received_at desc,e.id desc limit 26
 ) x;
 n:=jsonb_array_length(items);cur:=null;if n=26 then cur:=(items->24->>'eventId')::uuid;items:=items-25;end if;
 return jsonb_build_object('ok',true,'objectId',obj,'relatieId',rel,'items',items,'nextCursor',cur);
end $$;

create role portal_ci_activity_executor nologin noinherit nobypassrls;
grant usage on schema public,bito_portal_private to portal_ci_activity_executor;
grant select on bito_portal_private.settings,bito_portal_private.accounts,bito_portal_private.interest_events,bito_portal_private.bid_receipts,bito_portal_private.activity_progress to portal_ci_activity_executor;
grant select(id,relatie_id,portal_ci_actief) on public.relatie_contactpersonen to portal_ci_activity_executor;
create policy activity_settings_read on bito_portal_private.settings for select to portal_ci_activity_executor using(true);
create policy activity_accounts_read on bito_portal_private.accounts for select to portal_ci_activity_executor using(true);
create policy activity_events_read on bito_portal_private.interest_events for select to portal_ci_activity_executor using(true);
create policy activity_receipts_read on bito_portal_private.bid_receipts for select to portal_ci_activity_executor using(true);
create policy activity_progress_read on bito_portal_private.activity_progress for select to portal_ci_activity_executor using(true);
create policy activity_contact_read on public.relatie_contactpersonen for select to portal_ci_activity_executor using(true);
grant execute on function bito_portal_private.runtime_offers(text,text,uuid,uuid,integer) to portal_ci_activity_executor;
create index activity_events_scope_idx on bito_portal_private.interest_events(account_id,relation_id,contact_id,received_at desc,id desc);
create function bito_portal_private.runtime_activities(p_issuer text,p_subject text,p_cmd jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a bito_portal_private.accounts%rowtype; cur uuid; k text; cursor_date timestamptz; items jsonb; n integer; next_cursor uuid;
begin
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>4096 then raise exception 'invalid_command';end if;
 if (select count(*) from jsonb_object_keys(p_cmd))<>3 or not(p_cmd ?& array['actie','cursor','type']) or p_cmd->>'actie' is distinct from 'activiteiten' then raise exception 'invalid_command';end if;
 k:=p_cmd->>'type';cur:=(p_cmd->>'cursor')::uuid;
 if k is not null and k not in ('interesse','bezichtiging','bod') then raise exception 'invalid_command';end if;
 select x.* into a from bito_portal_private.accounts x join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=x.identity_issuer join public.relatie_contactpersonen c on c.id=x.contactpersoon_id and c.relatie_id=x.relatie_id and c.portal_ci_actief where x.identity_issuer=p_issuer and x.identity_subject=p_subject and x.status='goedgekeurd';
 if not found then raise exception 'activity_not_available';end if;
 if cur is not null then
  select e.received_at into cursor_date from bito_portal_private.interest_events e where e.id=cur and e.account_id=a.id and e.relation_id=a.relatie_id and e.contact_id=a.contactpersoon_id and (k is null or e.kind=k);
  if not found then raise exception 'activity_not_available';end if;
 end if;
 with own as materialized (
  select e.* from bito_portal_private.interest_events e where e.account_id=a.id and e.relation_id=a.relatie_id and e.contact_id=a.contactpersoon_id and (k is null or e.kind=k) and (cur is null or (e.received_at,e.id)<(cursor_date,cur))
  order by e.received_at desc,e.id desc limit 26
 )
 select coalesce(jsonb_agg(jsonb_build_object('cursor',e.id,'referentie',case when e.kind='bod' then b.id else e.id end,'type',e.kind,'datum',to_char(e.received_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'revision',e.revision,'titel',o.titel,'publicatieId',o.id,'status',case when o.id is not null then coalesce(g.status,'ontvangen') else 'ontvangen' end,'bijgewerkt',case when o.id is not null then to_char(g.shared_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') else null end,'momenten',e.viewing_moments,'voorkeur',e.viewing_note,'bod',b.submitted_payload) order by e.received_at desc,e.id desc),'[]'::jsonb) into items
 from own e
 left join bito_portal_private.bid_receipts b on b.id=e.bid_request_id and b.account_id=a.id and b.relation_id=a.relatie_id and b.contact_id=a.contactpersoon_id and b.publication_id=e.publication_id and b.revision=e.revision
 left join lateral (select id,titel from bito_portal_private.runtime_offers(p_issuer,p_subject,null,e.publication_id,1) where revision=e.revision) o on true
 left join lateral (select status,shared_at from bito_portal_private.activity_progress where event_id=e.id order by version desc limit 1) g on true;
 n:=jsonb_array_length(items);if n=26 then next_cursor:=(items->24->>'cursor')::uuid;items:=items-25;end if;
 select coalesce(jsonb_agg(x-'cursor' order by ord),'[]'::jsonb) into items from jsonb_array_elements(items) with ordinality as t(x,ord);
 return jsonb_build_object('ok',true,'items',items,'nextCursor',next_cursor);
end $$;
grant create on schema bito_portal_private to portal_ci_activity_executor;
alter function bito_portal_private.runtime_activities(text,text,jsonb) owner to portal_ci_activity_executor;
revoke create on schema bito_portal_private from portal_ci_activity_executor;
revoke all on function bito_portal_private.runtime_activities(text,text,jsonb) from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_internal_publication,portal_ci_registration,portal_ci_review;
grant execute on function bito_portal_private.runtime_activities(text,text,jsonb) to portal_ci_agreement_user;
commit;
