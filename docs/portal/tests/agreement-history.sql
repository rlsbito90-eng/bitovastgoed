\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- Preserve names at acceptance, not the current mutable CRM display label.
-- Earlier receipts with no snapshot remain explicitly unknown.
alter table bito_portal_private.agreement_acceptances add column party_snapshot text,add column contact_snapshot text;
create function bito_portal_private.snapshot_acceptance_party()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 select r.label,c.label into new.party_snapshot,new.contact_snapshot
 from public.relaties r join public.relatie_contactpersonen c on c.relatie_id=r.id where r.id=new.relation_id and c.id=new.contact_id;
 if new.party_snapshot is null or length(trim(new.party_snapshot)) not between 1 and 250 or new.contact_snapshot is null or length(trim(new.contact_snapshot)) not between 1 and 250 then raise exception 'terms_not_available';end if;
 return new;
end $$;
grant create on schema bito_portal_private to portal_ci_agreement_executor;
alter function bito_portal_private.snapshot_acceptance_party() owner to portal_ci_agreement_executor;
revoke create on schema bito_portal_private from portal_ci_agreement_executor;
revoke all on function bito_portal_private.snapshot_acceptance_party() from public,anon,authenticated,service_role,portal_ci_agreement_user,portal_ci_offer_reader;
create trigger snapshot_acceptance_party before insert on bito_portal_private.agreement_acceptances for each row execute function bito_portal_private.snapshot_acceptance_party();
grant select on bito_portal_private.agreement_acceptances,bito_portal_private.agreement_policies to portal_ci_publication_executor;
create policy history_accept_read on bito_portal_private.agreement_acceptances for select to portal_ci_publication_executor using(true);
create policy history_policy_read on bito_portal_private.agreement_policies for select to portal_ci_publication_executor using(true);
-- Strict internal actor, object and optional relation; no account identity or
-- other object data. History deliberately survives pause/archive/revocation.
create function bito_portal_private.runtime_agreement_history(p_actor uuid,p_cmd jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare obj uuid; rel uuid; proof uuid; cur uuid; p uuid; released integer; active boolean; action text; rows jsonb; item jsonb; t text; n integer; cursor_date timestamptz;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>4096 then raise exception 'invalid_command';end if;
 obj:=(p_cmd->>'objectId')::uuid;rel:=(p_cmd->>'relatieId')::uuid;action:=p_cmd->>'actie';
 if obj is null or not exists(select 1 from public.objecten where id=obj) then raise exception 'object_scope_denied';end if;
 select id,released_revision,status='gepubliceerd' into p,released,active from bito_portal_private.publications where object_id=obj;
 if action='historie' then
  cur:=(p_cmd->>'cursor')::uuid;
  if cur is not null then
   select accepted_at into cursor_date from bito_portal_private.agreement_acceptances where id=cur and publication_id=p and (rel is null or relation_id=rel);
   if not found then raise exception 'object_scope_denied';end if;
  end if;
  select coalesce(jsonb_agg(x.row order by x.accepted_at desc,x.id desc),'[]'::jsonb) into rows from (
   select e.id,e.accepted_at,jsonb_build_object('bewijs',e.id,'relatieId',e.relation_id,'contactId',e.contact_id,'partij',e.party_snapshot,'contact',e.contact_snapshot,'kind',e.kind,'revision',e.revision,'datum',to_char(e.accepted_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'hash',e.text_hash,'actueleVersie',coalesce(active and e.revision=released,false),'bevoegd',e.authority_attested) row
   from bito_portal_private.agreement_acceptances e where e.publication_id=p and (rel is null or e.relation_id=rel) and (cur is null or (e.accepted_at,e.id)<(cursor_date,cur))
   order by e.accepted_at desc,e.id desc limit 26
  ) x;
  n:=jsonb_array_length(rows);cur:=null;if n=26 then cur:=(rows->24->>'bewijs')::uuid;rows:=rows-25;end if;
  return jsonb_build_object('ok',true,'objectId',obj,'relatieId',rel,'items',rows,'nextCursor',cur);
 elsif action='bewijs' then
  proof:=(p_cmd->>'bewijs')::uuid;
  select jsonb_build_object('bewijs',e.id,'relatieId',e.relation_id,'contactId',e.contact_id,'partij',e.party_snapshot,'contact',e.contact_snapshot,'kind',e.kind,'revision',e.revision,'datum',to_char(e.accepted_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'hash',e.text_hash,'actueleVersie',coalesce(active and e.revision=released,false),'bevoegd',e.authority_attested),case when e.kind='nda' then a.nda_text else a.fee_text end
  into item,t from bito_portal_private.agreement_acceptances e join bito_portal_private.agreement_policies a on a.publication_id=e.publication_id and a.revision=e.revision where e.id=proof and e.publication_id=p and (rel is null or e.relation_id=rel);
  if item is null or t is null or encode(sha256(convert_to(t,'UTF8')),'hex') is distinct from item->>'hash' then raise exception 'object_scope_denied';end if;
  return jsonb_build_object('ok',true,'objectId',obj,'relatieId',rel,'item',item||jsonb_build_object('tekst',t));
 else raise exception 'invalid_command';end if;
end $$;
grant create on schema bito_portal_private to portal_ci_publication_executor;
alter function bito_portal_private.runtime_agreement_history(uuid,jsonb) owner to portal_ci_publication_executor;
revoke create on schema bito_portal_private from portal_ci_publication_executor;
revoke all on function bito_portal_private.runtime_agreement_history(uuid,jsonb) from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_agreement_user,portal_ci_registration,portal_ci_review;
grant execute on function bito_portal_private.runtime_agreement_history(uuid,jsonb) to portal_ci_internal_publication;
commit;
