\set ON_ERROR_STOP on
-- Disposable transaction-boundary rehearsal. No production migration.
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- The existing publication executor owns the narrowly scoped row lock.
-- No investor worker receives table UPDATE rights or access to object IDs.
-- Lock order: current publication row -> shared legal/account lock -> object
-- consent lock -> existing request/candidate locks. Publication uses the same
-- row-first order. Existing account/contact transitions hold the shared lock.
create function bito_portal_private.lock_current_release(p_id uuid,p_revision integer)
returns uuid language plpgsql volatile security definer set search_path='' as $release$
declare obj uuid;
begin
 select p.object_id into obj from bito_portal_private.publications p
 where p.id=p_id and p.status='gepubliceerd' and p.released_revision=p_revision for share of p;
 return obj;
end $release$;
grant create on schema bito_portal_private to portal_ci_publication_executor;
alter function bito_portal_private.lock_current_release(uuid,integer) owner to portal_ci_publication_executor;
revoke create on schema bito_portal_private from portal_ci_publication_executor;
revoke all on function bito_portal_private.lock_current_release(uuid,integer) from public,anon,authenticated,service_role,portal_ci_v1_action_worker,portal_ci_terms_worker;
grant execute on function bito_portal_private.lock_current_release(uuid,integer) to portal_ci_v1_action_executor,portal_ci_object_terms_executor;

create or replace function bito_portal_private.runtime_v1_action(p_issuer text,p_subject text,p_email text,p_cmd jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $action$
declare act text; p uuid; rev integer; obj uuid; action_kind text; gate text; result jsonb; items jsonb; n integer; next_cursor uuid;
begin
 if p_cmd is null or jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>8192 then raise exception 'invalid_command';end if;
 act:=p_cmd->>'actie';
 if act is null or act not in ('afgeschermd','activiteiten','interesse','interesse_status','bezichtiging','bezichtiging_status','bod','bod_status') then raise exception 'terms_not_available';end if;
 if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'terms_not_available';end if;
 if act='afgeschermd' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>2 or not(p_cmd ?& array['actie','cursor']) then raise exception 'invalid_command';end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]'::jsonb) into items from bito_portal_private.runtime_v1_locked_page(p_issuer,p_subject,p_email,(p_cmd->>'cursor')::uuid,25) x;
  n:=jsonb_array_length(items);if n=25 then next_cursor:=(items->23->>'id')::uuid;items:=items-24;end if;
  return jsonb_build_object('ok',true,'items',items,'nextCursor',next_cursor);
 end if;
 if act='activiteiten' then
  result:=bito_portal_private.runtime_activities(p_issuer,p_subject,p_cmd);
  -- Keep the investor's own historical receipt; never expose stale/legacy
  -- offer titles, links or progress without current versioned permission.
  select coalesce(jsonb_agg(case when x->>'publicatieId' is not null and
   bito_portal_private.versioned_agreement_status(p_issuer,p_subject,(x->>'publicatieId')::uuid,(x->>'revision')::integer,'detail')='toegestaan'
   then x else x||jsonb_build_object('titel',null,'publicatieId',null,'status','ontvangen','bijgewerkt',null) end order by ord),'[]'::jsonb)
   into items from jsonb_array_elements(result->'items') with ordinality as t(x,ord);
  if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'terms_not_available';end if;
  return jsonb_set(result,'{items}',items);
 end if;
 p:=(p_cmd->>'id')::uuid;rev:=(p_cmd->>'revision')::integer;
 -- Serialize mutating submissions with publication changes, account transitions,
 -- contact blocks and seller permission changes. Recheck after acquiring locks.
 if act in ('interesse','bezichtiging','bod') then
  obj:=bito_portal_private.lock_current_release(p,rev);
  if obj is null then raise exception 'terms_not_available';end if;
  perform pg_advisory_xact_lock(739128,1);
  perform pg_advisory_xact_lock(hashtextextended(obj::text,739127));
  if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'terms_not_available';end if;
 end if;
 action_kind:=case when act in ('bod','bod_status') then 'bod' when act in ('bezichtiging','bezichtiging_status') then 'bezichtiging' else 'interesse' end;
 gate:=bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p,rev,action_kind);
 if gate is distinct from 'toegestaan' and not(gate is not distinct from 'fee_verplicht' and action_kind in ('bod','bezichtiging')) then raise exception 'terms_not_available';end if;
 if action_kind='bod' then result:=bito_portal_private.runtime_bid_api(p_issuer,p_subject,p_cmd);
 else result:=bito_portal_private.runtime_interest_api(p_issuer,p_subject,p_cmd);end if;
 -- A changed legal identity or gate observed during the command causes the
 -- entire transaction to fail, including any underlying CRM registration.
 if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) or
 bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p,rev,action_kind) is distinct from gate then raise exception 'terms_not_available';end if;
 return result;
end $action$;

create or replace function bito_portal_private.runtime_inbox_transition(p_actor uuid,p_account uuid,p_revision integer,p_action text)
returns jsonb language plpgsql security definer set search_path='' as $transition$
declare expected_status text;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_action not in ('afwijzen','opschorten','intrekken','herbeoordelen') or p_action is null or p_revision is null or p_revision<0 or p_revision>=2147483647 then raise exception 'invalid_review';end if;
 perform pg_advisory_xact_lock(739128,1);
 if not exists(select 1 from bito_portal_private.accounts a join bito_portal_private.settings s on s.singleton and s.test_issuer=a.identity_issuer where a.id=p_account and a.revision=p_revision) then raise exception 'onboarding_review_conflict';end if;
 if not bito_portal_private.runtime_beoordeel(p_actor,p_account,p_revision,p_action,null,null,false) then raise exception 'onboarding_review_conflict';end if;
 expected_status:=case p_action when 'afwijzen' then 'afgewezen' when 'opschorten' then 'opgeschort' when 'intrekken' then 'ingetrokken' else 'in_beoordeling' end;
 return jsonb_build_object('ok',true,'accountId',p_account,'revision',p_revision+1,'status',expected_status);
end $transition$;

create or replace function bito_portal_private.runtime_object_terms(p_issuer text,p_subject text,p_command jsonb)
returns jsonb language plpgsql security definer set search_path='' as $object_terms$
declare action text:=p_command->>'actie'; k text:=p_command->>'soort'; p uuid; rev integer; obj uuid;
 pin bito_portal_private.terms_release_pins%rowtype; a bito_portal_private.accounts%rowtype;
 v bito_portal_private.terms_versions%rowtype; platform jsonb; target uuid; proof uuid; existing uuid; proof_at timestamptz; fee_bps integer;
begin
 if p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>2048 or action is null or k is null or k not in ('object_nda','buyer_fee') then raise exception 'invalid_command';end if;
 if action='lezen' then
  if (select count(*) from jsonb_object_keys(p_command))<>4 or not(p_command ?& array['actie','soort','id','revision']) then raise exception 'invalid_command';end if;
 elsif action='bevestigen' then
  if (select count(*) from jsonb_object_keys(p_command))<>8 or not(p_command ?& array['actie','soort','id','revision','versie','hash','bevoegd','akkoord']) or p_command->'bevoegd' is distinct from 'true'::jsonb or p_command->'akkoord' is distinct from 'true'::jsonb then raise exception 'invalid_command';end if;
 else raise exception 'invalid_command';end if;
 p:=(p_command->>'id')::uuid;rev:=(p_command->>'revision')::integer;
 if p is null or rev is null or rev<1 then raise exception 'invalid_command';end if;
 if action='bevestigen' then
  obj:=bito_portal_private.lock_current_release(p,rev);
  if obj is null then raise exception 'terms_not_available' using errcode='42501';end if;
 end if;
 perform pg_advisory_xact_lock(739128,1);
 if obj is not null then perform pg_advisory_xact_lock(hashtextextended(obj::text,739127));end if;
 if not exists(select 1 from bito_portal_private.eligible_offers_internal(p_issuer,p_subject,null,p,1) x where x.id=p and x.revision=rev) then raise exception 'terms_not_available' using errcode='42501';end if;
 platform:=bito_portal_private.runtime_platform_nda(p_issuer,p_subject,'{"actie":"lezen"}');
 if platform->>'status' is distinct from 'geaccepteerd' then raise exception 'platform_nda_required';end if;
 select * into strict a from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject;
 select * into pin from bito_portal_private.terms_release_pins where publication_id=p and revision=rev;
 if not found or platform->>'versie' is distinct from pin.platform_version::text then raise exception 'terms_not_available';end if;
 if k='buyer_fee' and pin.object_nda_version is not null and bito_portal_private.current_object_terms(pin.object_nda_version,a.id,a.relatie_id,a.contactpersoon_id) is null then raise exception 'object_nda_required';end if;
 target:=case when k='object_nda' then pin.object_nda_version else pin.buyer_fee_version end;
 if target is null then
  if action='bevestigen' then raise exception 'terms_not_available';end if;
  return jsonb_build_object('id',p,'revision',rev,'soort',k,'status','niet_verplicht','versie',null,'hash',null,'tekst',null,'bewijs',null,'datum',null);
 end if;
 select * into v from bito_portal_private.terms_versions where id=target and kind=k and valid_from<=now();
 if not found or (v.valid_until is not null and v.valid_until<=now()) or exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id) then raise exception 'terms_not_available';end if;
 proof:=bito_portal_private.current_object_terms(v.id,a.id,a.relatie_id,a.contactpersoon_id);
 if action='bevestigen' then
  if p_command->>'versie' is distinct from v.id::text or p_command->>'hash' is distinct from v.terms_hash then raise exception 'terms_revision_conflict';end if;
  if proof is null then
   select id into existing from bito_portal_private.terms_evidence where version_id=v.id and account_id=a.id and relation_id=a.relatie_id and contact_id=a.contactpersoon_id;
   if existing is not null then raise exception 'evidence_review_required';end if;
   insert into bito_portal_private.terms_evidence(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,valid_until)
   values(v.id,v.terms_hash,a.id,a.relatie_id,a.contactpersoon_id,true,v.valid_until) returning id into proof;
  end if;
 end if;
 select accepted_at into proof_at from bito_portal_private.terms_evidence where id=proof;
 if k='buyer_fee' then select basis_points into fee_bps from bito_portal_private.object_fee_metadata where terms_id=v.id;end if;
 return jsonb_build_object('id',p,'revision',rev,'soort',k,'nummer',v.version_no,'status',case when proof is null then 'akkoord_verplicht' else 'geaccepteerd' end,'versie',v.id,'hash',v.terms_hash,'tekst',v.terms,'bewijs',proof,'datum',proof_at)||case when fee_bps is null then '{}'::jsonb else jsonb_build_object('percentageBp',fee_bps) end;
end $object_terms$;
-- Direct CRM writes, direct DBA changes and provider session revocation do not
-- necessarily use these advisory locks. Keep live checks and do not claim a
-- serializable guarantee across those independent systems.
commit;
