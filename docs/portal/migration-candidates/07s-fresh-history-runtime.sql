-- Review-only fresh history and verified access entrypoints.
-- Account proof scope is not a relation-wide authorization.
create function bito_portal_private.receipt_history_projection(p_rel uuid,p_account uuid,p_contact uuid,p_after uuid,p_proof uuid)
returns jsonb language sql stable security invoker set search_path='' as $projection$
 select coalesce(jsonb_agg(q.item order by q.id),'[]'::jsonb)
 from (
  select e.id,jsonb_build_object('bewijs',e.id,'soort',v.kind,'objectId',v.object_id,'voorwaardenId',v.id,'versie',v.version_no,'hash',e.terms_hash,'tekst',v.terms,'partij',e.party_snapshot,'contact',e.contact_snapshot,'datum',e.accepted_at,'bevoegd',e.authority_attested,'ingetrokken',exists(select 1 from bito_portal_private.terms_evidence_withdrawals w where w.evidence_id=e.id)) || case when b.registration_id is not null then jsonb_build_object('registratie',jsonb_build_object('bewijs',b.registration_id,'partij',b.verified_party,'gecontroleerdOp',b.reviewed_at)) else '{}'::jsonb end || case when e.replaces_evidence_id is not null or x.new_evidence_id is not null then jsonb_build_object('bewijsrevisie',e.evidence_revision,'vervangt',e.replaces_evidence_id,'vervangenDoor',x.new_evidence_id) else '{}'::jsonb end
   || case when e.receipt_publication_id is not null then jsonb_build_object('propositie',jsonb_build_object('publicatieId',e.receipt_publication_id,'revision',e.receipt_publication_revision,'titel',e.receipt_title,'regio',e.receipt_region)) else '{}'::jsonb end
   || case when e.receipt_fee_bp is not null then jsonb_build_object('percentageBp',e.receipt_fee_bp) else '{}'::jsonb end item
  from bito_portal_private.terms_evidence e join bito_portal_private.terms_versions v on v.id=e.version_id and v.terms_hash=e.terms_hash
  left join bito_portal_private.onboarding_nda_bindings b on b.evidence_id=e.id and b.account_id=e.account_id and b.relation_id=e.relation_id and b.contact_id=e.contact_id
  left join bito_portal_private.onboarding_evidence_replacements x on x.old_evidence_id=e.id and x.account_id=e.account_id
  where e.relation_id=p_rel and (p_account is null or (e.account_id=p_account and e.contact_id=p_contact))
  and (p_after is null or e.id>p_after) and (p_proof is null or e.id=p_proof) order by e.id limit 26
 ) q
$projection$;
create function bito_portal_private.runtime_relation_receipts(p_actor uuid,p_rel uuid,p_after uuid,p_proof uuid default null)
returns jsonb language plpgsql stable set search_path='' as $relation$
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_rel is null or not exists(select 1 from public.relaties where id=p_rel) then raise exception 'relation_not_available' using errcode='42501';end if;
 return bito_portal_private.receipt_history_projection(p_rel,null,null,p_after,p_proof);
end $relation$;
create function bito_portal_private.runtime_agreement_history(p_actor uuid,p_cmd jsonb)
returns jsonb language plpgsql stable set search_path='' as $history$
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

create function bito_portal_private.runtime_v1_own_receipts(p_issuer text,p_subject text,p_email text,p_after uuid,p_proof uuid)
returns jsonb language plpgsql stable set search_path='' as $own$
declare a bito_portal_private.accounts%rowtype;
begin
 if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'account_not_available' using errcode='42501';end if;
 select * into strict a from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject and status='goedgekeurd';
 return bito_portal_private.receipt_history_projection(a.relatie_id,a.id,a.contactpersoon_id,p_after,p_proof);
end $own$;

create function bito_portal_private.runtime_v1_live_access(p_issuer text,p_subject text,p_email text)
returns boolean language sql stable set search_path='' as $access$
 select bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email)
$access$;

revoke all on function bito_portal_private.receipt_history_projection(uuid,uuid,uuid,uuid,uuid),bito_portal_private.runtime_relation_receipts(uuid,uuid,uuid,uuid),bito_portal_private.runtime_agreement_history(uuid,jsonb),bito_portal_private.runtime_v1_own_receipts(text,text,text,uuid,uuid),bito_portal_private.runtime_v1_live_access(text,text,text) from public,anon,authenticated,service_role;
