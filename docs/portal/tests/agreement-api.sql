\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- Party labels from the synthetic CRM; actual legal identity mapping follows.
grant select(id,label) on public.relaties to portal_ci_agreement_executor;
grant select(id,label,relatie_id) on public.relatie_contactpersonen to portal_ci_agreement_executor;
create policy agreement_relation on public.relaties for select to portal_ci_agreement_executor using(true);
create policy agreement_contact on public.relatie_contactpersonen for select to portal_ci_agreement_executor using(true);
grant execute on function bito_portal_private.runtime_locked_offers(text,text,uuid,uuid,integer) to portal_ci_agreement_executor;
create function bito_portal_private.runtime_agreement_api(p_issuer text,p_subject text,p_cmd jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare action text:=p_cmd->>'actie'; p uuid; rev integer; k text; h text; t jsonb; e uuid; items jsonb; n integer; next_cursor uuid; party text; contact text;
begin
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>4096 then raise exception 'invalid_command';end if;
 if action='afgeschermd' then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]'::jsonb) into items from bito_portal_private.runtime_locked_offers(p_issuer,p_subject,(p_cmd->>'cursor')::uuid,null,25) x;
  n:=jsonb_array_length(items);if n=25 then next_cursor:=(items->23->>'id')::uuid;items:=items-24;end if;
  return jsonb_build_object('ok',true,'items',items,'nextCursor',next_cursor);
 end if;
 p:=(p_cmd->>'id')::uuid;rev:=(p_cmd->>'revision')::integer;k:=p_cmd->>'kind';
 if p is null or rev is null or k is null or k not in ('nda','fee') then raise exception 'invalid_command';end if;
 if action='voorwaarden' then
  select jsonb_build_object('tekst',v.tekst,'hash',v.hash) into t from bito_portal_private.agreement_terms(p_issuer,p_subject,p,rev,k) v;
  if t is not null then
   select r.label,c.label into party,contact from bito_portal_private.accounts a join public.relaties r on r.id=a.relatie_id join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id where a.identity_issuer=p_issuer and a.identity_subject=p_subject;
   if party is null or length(trim(party)) not between 1 and 250 or contact is null or length(trim(contact)) not between 1 and 250 then raise exception 'terms_not_available';end if;
   t:=t||jsonb_build_object('partij',party,'contact',contact);
  end if;
  return jsonb_build_object('ok',true,'id',p,'revision',rev,'kind',k,'voorwaarden',t);
 elsif action='bevestigen' then
  if p_cmd->'bevoegd' is distinct from 'true'::jsonb or p_cmd->'akkoord' is distinct from 'true'::jsonb then raise exception 'authority_required';end if;
  -- Recheck party display and current terms inside the same command.
  t:=bito_portal_private.runtime_agreement_api(p_issuer,p_subject,jsonb_build_object('actie','voorwaarden','id',p,'revision',rev,'kind',k))->'voorwaarden';
  h:=p_cmd->>'hash';
  if t->>'hash' is null or t->>'hash' is distinct from h then raise exception 'terms_not_available';end if;
  e:=bito_portal_private.accept_agreement(p_issuer,p_subject,p,rev,k,h,true);
  return jsonb_build_object('ok',true,'id',p,'revision',rev,'kind',k,'hash',h,'bewijs',e);
 else raise exception 'invalid_command';end if;
end $$;
grant create on schema bito_portal_private to portal_ci_agreement_executor;
alter function bito_portal_private.runtime_agreement_api(text,text,jsonb) owner to portal_ci_agreement_executor;
revoke create on schema bito_portal_private from portal_ci_agreement_executor;
revoke all on function bito_portal_private.runtime_agreement_api(text,text,jsonb) from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_internal_publication,portal_ci_registration,portal_ci_review;
grant execute on function bito_portal_private.runtime_agreement_api(text,text,jsonb) to portal_ci_agreement_user;
-- Remove the old raw acceptance entrypoints from the transport login.
revoke execute on function bito_portal_private.accept_agreement(text,text,uuid,integer,text,text,boolean),bito_portal_private.agreement_terms(text,text,uuid,integer,text),bito_portal_private.runtime_locked_offers(text,text,uuid,uuid,integer) from portal_ci_agreement_user;
alter role portal_ci_agreement_user login password 'fixture_agreement_only';
commit;
