-- REVIEW CANDIDATE 06e: object agreement history from versioned evidence.
-- Keep existing object-scoped internal route; no legacy evidence conversion.
-- Terms version numbers are NOT publication revisions. A current pin only
-- denotes the terms selected for the current release, never current access.
-- Requires explicit narrow read grants and existing internal actor checks.
create or replace function bito_portal_private.runtime_agreement_history(p_actor uuid,p_cmd jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $history$
declare obj uuid; rel uuid; proof uuid; cur uuid; p uuid; released integer; active boolean; action text; rows jsonb; item jsonb; t text; n integer; cursor_date timestamptz;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>4096 or (select count(*) from jsonb_object_keys(p_cmd))<>4 or not(p_cmd ?& array['actie','objectId','relatieId']) then raise exception 'invalid_command';end if;
 obj:=(p_cmd->>'objectId')::uuid;rel:=(p_cmd->>'relatieId')::uuid;action:=p_cmd->>'actie';
 if obj is null or not exists(select 1 from public.objecten where id=obj) then raise exception 'object_scope_denied';end if;
 select id,released_revision,status='gepubliceerd' into p,released,active from bito_portal_private.publications where object_id=obj;
 if action='historie' and p_cmd ? 'cursor' then
  cur:=(p_cmd->>'cursor')::uuid;
  if cur is not null then
   select e.accepted_at into cursor_date from bito_portal_private.terms_evidence e join bito_portal_private.terms_versions v on v.id=e.version_id and v.terms_hash=e.terms_hash where e.id=cur and v.object_id=obj and v.kind in ('object_nda','buyer_fee') and (rel is null or e.relation_id=rel);
   if not found then raise exception 'object_scope_denied';end if;
  end if;
  select coalesce(jsonb_agg(x.row order by x.accepted_at desc,x.id desc),'[]'::jsonb) into rows from (
   select e.id,e.accepted_at,jsonb_build_object('bewijs',e.id,'relatieId',e.relation_id,'contactId',e.contact_id,'partij',e.party_snapshot,'contact',e.contact_snapshot,'kind',case when v.kind='object_nda' then 'nda' else 'fee' end,'revision',v.version_no,'versieType','voorwaarden','datum',to_char(e.accepted_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'hash',e.terms_hash,'actueleVersie',coalesce(active and exists(select 1 from bito_portal_private.terms_release_pins pin where pin.publication_id=p and pin.revision=released and v.id in (pin.object_nda_version,pin.buyer_fee_version)),false),'bevoegd',e.authority_attested,'ingetrokken',exists(select 1 from bito_portal_private.terms_evidence_withdrawals w where w.evidence_id=e.id)) row
   from bito_portal_private.terms_evidence e join bito_portal_private.terms_versions v on v.id=e.version_id and v.terms_hash=e.terms_hash
   where v.object_id=obj and v.kind in ('object_nda','buyer_fee') and (rel is null or e.relation_id=rel) and (cur is null or (e.accepted_at,e.id)<(cursor_date,cur))
   order by e.accepted_at desc,e.id desc limit 26
  ) x;
  n:=jsonb_array_length(rows);cur:=null;if n=26 then cur:=(rows->24->>'bewijs')::uuid;rows:=rows-25;end if;
  return jsonb_build_object('ok',true,'objectId',obj,'relatieId',rel,'items',rows,'nextCursor',cur);
 elsif action='bewijs' and p_cmd ? 'bewijs' then
  proof:=(p_cmd->>'bewijs')::uuid;
  select jsonb_build_object('bewijs',e.id,'relatieId',e.relation_id,'contactId',e.contact_id,'partij',e.party_snapshot,'contact',e.contact_snapshot,'kind',case when v.kind='object_nda' then 'nda' else 'fee' end,'revision',v.version_no,'versieType','voorwaarden','datum',to_char(e.accepted_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'hash',e.terms_hash,'actueleVersie',coalesce(active and exists(select 1 from bito_portal_private.terms_release_pins pin where pin.publication_id=p and pin.revision=released and v.id in (pin.object_nda_version,pin.buyer_fee_version)),false),'bevoegd',e.authority_attested,'ingetrokken',exists(select 1 from bito_portal_private.terms_evidence_withdrawals w where w.evidence_id=e.id)),v.terms
  into item,t from bito_portal_private.terms_evidence e join bito_portal_private.terms_versions v on v.id=e.version_id and v.terms_hash=e.terms_hash where e.id=proof and v.object_id=obj and v.kind in ('object_nda','buyer_fee') and (rel is null or e.relation_id=rel);
  if item is null or t is null or encode(sha256(convert_to(t,'UTF8')),'hex') is distinct from item->>'hash' then raise exception 'object_scope_denied';end if;
  return jsonb_build_object('ok',true,'objectId',obj,'relatieId',rel,'item',item||jsonb_build_object('tekst',t));
 else raise exception 'invalid_command';end if;
end $history$;
