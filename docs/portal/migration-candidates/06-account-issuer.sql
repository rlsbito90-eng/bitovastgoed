-- REVIEW CANDIDATE 06c — configured issuer reconciliation (18 functions).
-- Existing reviewed function bodies, exact issuer-field substitution only.
-- Replacement rehearsal; no role provisioning, grants or production execution.
-- Requires the reviewed schema and preceding 06-versioned-gates.sql.
create or replace function bito_portal_private.runtime_inbox_contacts(p_actor uuid,p_account uuid,p_revision integer,p_email text)
returns jsonb language plpgsql stable security definer set search_path='' as $contacts$
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if not exists(select 1 from bito_portal_private.accounts a join bito_portal_private.settings s on s.singleton and s.external_issuer=a.identity_issuer where a.id=p_account and a.revision=p_revision) then raise exception 'onboarding_review_conflict';end if;
 if p_email is null or length(p_email)>254 or p_email<>lower(btrim(p_email)) or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then return '[]'::jsonb;end if;
 return coalesce((select jsonb_agg(q.item order by q.id) from (
 select c.id,jsonb_build_object('relatieId',r.id,'contactpersoonId',c.id,'label',left(r.bedrijfsnaam||' — '||c.naam,500)) item
 from public.relatie_contactpersonen c join public.relaties r on r.id=c.relatie_id and r.soft_deleted_at is null
 where not bito_portal_private.contact_is_blocked(r.id,c.id) and lower(trim(c.email))=p_email and nullif(trim(c.naam),'') is not null and nullif(trim(r.bedrijfsnaam),'') is not null order by c.id limit 11) q),'[]'::jsonb);
end $contacts$;

create or replace function bito_portal_private.runtime_approve_onboarding(p_actor uuid,p_cmd jsonb,p_verified boolean)
returns jsonb language plpgsql security definer set search_path='' as $approve$
declare a bito_portal_private.accounts%rowtype; o bito_portal_private.onboarding_nda_evidence%rowtype; v bito_portal_private.terms_versions%rowtype; e uuid; rel uuid; contact uuid; previous bito_portal_private.terms_evidence%rowtype; prior bito_portal_private.onboarding_nda_bindings%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_verified is distinct from true then raise exception 'applicant_identity_not_verified';end if;
 if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>8192 or (select count(*) from jsonb_object_keys(p_cmd))<>(case when p_cmd ? 'vervangAkkoordbewijs' then 10 else 9 end) or not(p_cmd ?& array['accountId','expectedRevision','bewijs','relatieId','contactpersoonId','partij','bevoegdheidGecontroleerd','partijGecontroleerd','referentie']) or p_cmd->'bevoegdheidGecontroleerd' is distinct from 'true'::jsonb or p_cmd->'partijGecontroleerd' is distinct from 'true'::jsonb or not bito_portal_private.valid_onboarding_party(p_cmd->'partij') or jsonb_typeof(p_cmd->'referentie') is distinct from 'string' or length(trim(p_cmd->>'referentie')) not between 1 and 500 then raise exception 'invalid_review';end if;
 perform pg_advisory_xact_lock(739128,1);
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.external_issuer=ac.identity_issuer where ac.id=(p_cmd->>'accountId')::uuid and ac.status='in_beoordeling' and ac.revision::text=p_cmd->>'expectedRevision' for update of ac;
 if not found then raise exception 'onboarding_review_conflict';end if;
 select * into v from bito_portal_private.terms_versions where kind='platform_nda' and valid_from<=now() order by version_no desc limit 1;
 if not found or not exists(select 1 from bito_portal_private.platform_document_activations x where x.terms_id=v.id) or (v.valid_until is not null and v.valid_until<=now()) or exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id) then raise exception 'terms_not_available';end if;
 select * into o from bito_portal_private.onboarding_nda_evidence where id=(p_cmd->>'bewijs')::uuid and account_id=a.id and account_revision=a.revision and version_id=v.id and terms_hash=v.terms_hash and authority_attested and accepted_at>=v.valid_from and accepted_at<=now();
 if not found then raise exception 'onboarding_review_conflict';end if;
 if o.party is distinct from p_cmd->'partij' then raise exception 'onboarding_party_conflict';end if;
 rel:=(p_cmd->>'relatieId')::uuid;contact:=(p_cmd->>'contactpersoonId')::uuid;
 -- Verified-source wrapper locks and validates the complete legal party and provider email.
 if not exists(select 1 from public.relaties r join public.relatie_contactpersonen c on c.relatie_id=r.id where r.id=rel and c.id=contact and r.soft_deleted_at is null and not bito_portal_private.contact_is_blocked(r.id,c.id) and bito_portal_private.normalize_legal_source(r.bedrijfsnaam)=bito_portal_private.normalize_legal_source(o.party->>'naam') and bito_portal_private.normalize_legal_source(c.naam)=bito_portal_private.normalize_legal_source(o.party->>'vertegenwoordiger')) then raise exception 'onboarding_party_conflict';end if;
 -- A material party change within the same CRM scope needs a separate
 -- object agreement review. Never silently carry previous object proofs over.
 if exists(select 1 from bito_portal_private.onboarding_nda_bindings b where b.account_id=a.id and b.relation_id=rel and b.contact_id=contact and b.approved_revision=(select max(x.approved_revision) from bito_portal_private.onboarding_nda_bindings x where x.account_id=a.id and x.relation_id=rel and x.contact_id=contact) and b.verified_party is distinct from o.party) then raise exception 'onboarding_party_change_review_required';end if;
 select * into previous from bito_portal_private.terms_evidence where version_id=v.id and account_id=a.id and relation_id=rel and contact_id=contact order by evidence_revision desc limit 1;
 if previous.id is not null then
  if p_cmd->>'vervangAkkoordbewijs' is distinct from previous.id::text then raise exception 'evidence_review_required';end if;
  select * into prior from bito_portal_private.onboarding_nda_bindings b where b.evidence_id=previous.id and b.account_id=a.id and b.relation_id=rel and b.contact_id=contact and b.verified_party=o.party and b.approved_revision<a.revision and a.relatie_id=rel and a.contactpersoon_id=contact
  and b.approved_revision=(select max(x.approved_revision) from bito_portal_private.onboarding_nda_bindings x where x.account_id=a.id);
  if not found or previous.evidence_revision>=2147483647 then raise exception 'evidence_review_required';end if;
  insert into bito_portal_private.terms_evidence_withdrawals(evidence_id,withdrawn_by,reason) values(previous.id,p_actor,'Technisch vervangen na nieuw registratieakkoord; historisch bewijs blijft behouden') on conflict(evidence_id) do nothing;
  insert into bito_portal_private.terms_evidence(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,accepted_at,valid_until,evidence_revision,replaces_evidence_id)
  values(v.id,v.terms_hash,a.id,rel,contact,true,o.accepted_at,v.valid_until,previous.evidence_revision+1,previous.id) returning id into e;
  insert into bito_portal_private.onboarding_evidence_replacements(old_evidence_id,new_evidence_id,registration_id,account_id,reviewed_by,review_reference)
  values(previous.id,e,o.id,a.id,p_actor,trim(p_cmd->>'referentie'));
 else
  if p_cmd ? 'vervangAkkoordbewijs' then raise exception 'evidence_review_required';end if;
  insert into bito_portal_private.terms_evidence(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,accepted_at,valid_until)
  values(v.id,v.terms_hash,a.id,rel,contact,true,o.accepted_at,v.valid_until) returning id into e;
 end if;
 insert into bito_portal_private.onboarding_nda_bindings(registration_id,evidence_id,account_id,approved_revision,relation_id,contact_id,verified_party,review_reference,reviewed_by)
 values(o.id,e,a.id,a.revision+1,rel,contact,o.party,trim(p_cmd->>'referentie'),p_actor);
 if not bito_portal_private.beoordeel_account(p_actor,a.id,a.revision,'goedkeuren',rel,contact,true) then raise exception 'onboarding_review_conflict';end if;
 return jsonb_build_object('accountId',a.id,'revision',a.revision+1,'status','goedgekeurd','registratiebewijs',o.id,'akkoordbewijs',e,'akkoordOp',o.accepted_at);
end $approve$;

create or replace function bito_portal_private.reusable_onboarding_binding(p_account uuid)
returns bito_portal_private.onboarding_nda_bindings
language sql stable security invoker set search_path='' as $reusable$
 select b.* from bito_portal_private.onboarding_nda_bindings b
 join bito_portal_private.accounts a on a.id=b.account_id and a.status='opgeschort' and a.relatie_id=b.relation_id and a.contactpersoon_id=b.contact_id
 join bito_portal_private.settings s on s.singleton and s.enabled and s.external_issuer=a.identity_issuer
 join public.relaties r on r.id=b.relation_id and r.soft_deleted_at is null and bito_portal_private.normalize_legal_source(r.bedrijfsnaam)=bito_portal_private.normalize_legal_source(b.verified_party->>'naam')
 join public.relatie_contactpersonen c on c.id=b.contact_id and c.relatie_id=r.id and not bito_portal_private.contact_is_blocked(r.id,c.id) and bito_portal_private.normalize_legal_source(c.naam)=bito_portal_private.normalize_legal_source(b.verified_party->>'vertegenwoordiger')
 join bito_portal_private.onboarding_nda_evidence o on o.id=b.registration_id and o.account_id=a.id and o.party=b.verified_party
 join bito_portal_private.terms_evidence e on e.id=b.evidence_id and e.account_id=a.id and e.relation_id=r.id and e.contact_id=c.id and e.version_id=o.version_id and e.terms_hash=o.terms_hash and e.accepted_at=o.accepted_at and e.authority_attested
 join bito_portal_private.terms_versions v on v.id=e.version_id and v.kind='platform_nda' and v.terms_hash=e.terms_hash
 where a.id=p_account and b.approved_revision<a.revision
 and b.approved_revision=(select max(last_binding.approved_revision) from bito_portal_private.onboarding_nda_bindings last_binding where last_binding.account_id=a.id)
 and v.id=(select x.id from bito_portal_private.terms_versions x where x.kind='platform_nda' and x.valid_from<=now() order by x.version_no desc limit 1)
 and exists(select 1 from bito_portal_private.platform_document_activations x where x.terms_id=v.id)
 and e.accepted_at>=v.valid_from and e.accepted_at<=now() and (v.valid_until is null or v.valid_until>now()) and (e.valid_until is null or e.valid_until>now())
 and not exists(select 1 from bito_portal_private.terms_version_withdrawals x where x.version_id=v.id)
 and not exists(select 1 from bito_portal_private.terms_evidence_withdrawals x where x.evidence_id=e.id)
 order by b.approved_revision desc limit 1
$reusable$;

create or replace function bito_portal_private.runtime_platform_nda(p_issuer text,p_subject text,p_command jsonb)
returns jsonb language plpgsql security definer set search_path='' as $platform_nda$
declare a bito_portal_private.accounts%rowtype; v bito_portal_private.terms_versions%rowtype; e bito_portal_private.terms_evidence%rowtype; action text:=p_command->>'actie'; current_evidence boolean;
begin
 if p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>2048 or action is null then raise exception 'invalid_command';end if;
 if action='lezen' then
  if (select count(*) from jsonb_object_keys(p_command))<>1 then raise exception 'invalid_command';end if;
 elsif action='bevestigen' then
  if (select count(*) from jsonb_object_keys(p_command))<>5 or not(p_command ?& array['actie','versie','hash','bevoegd','akkoord']) or p_command->'bevoegd' is distinct from 'true'::jsonb or p_command->'akkoord' is distinct from 'true'::jsonb then raise exception 'invalid_command';end if;
 else raise exception 'invalid_command';end if;
 -- Global lock reserved for future version issuance/withdrawal commands.
 perform pg_advisory_xact_lock(739128,1);
 select ac.* into a from bito_portal_private.accounts ac
 join bito_portal_private.settings s on s.singleton and s.enabled and s.external_issuer=ac.identity_issuer
 join public.relaties r on r.id=ac.relatie_id and r.soft_deleted_at is null
 join public.relatie_contactpersonen c on c.id=ac.contactpersoon_id and c.relatie_id=ac.relatie_id and bito_portal_private.contact_is_current(ac.relatie_id,ac.contactpersoon_id)
 where ac.identity_issuer=p_issuer and ac.identity_subject=p_subject and ac.status='goedgekeurd';
 if not found then raise exception 'account_not_available' using errcode='42501';end if;
 -- Latest effective version is authoritative. Never fall back after withdrawal.
 select * into v from bito_portal_private.terms_versions where kind='platform_nda' and object_id is null and valid_from<=now() order by version_no desc limit 1;
 if not found or (v.valid_until is not null and v.valid_until<=now()) or exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id) then raise exception 'terms_not_available';end if;
 select * into e from bito_portal_private.terms_evidence where version_id=v.id and account_id=a.id and relation_id=a.relatie_id and contact_id=a.contactpersoon_id order by evidence_revision desc limit 1;
 current_evidence:=e.id is not null and e.terms_hash=v.terms_hash and e.authority_attested and e.accepted_at>=v.valid_from and e.accepted_at<=now() and (e.valid_until is null or e.valid_until>now()) and not exists(select 1 from bito_portal_private.terms_evidence_withdrawals w where w.evidence_id=e.id);
 if action='bevestigen' then
  if p_command->>'versie' is distinct from v.id::text or p_command->>'hash' is distinct from v.terms_hash then raise exception 'terms_revision_conflict';end if;
  if e.id is not null and not current_evidence then raise exception 'evidence_review_required';end if;
  if not current_evidence then
   insert into bito_portal_private.terms_evidence(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,valid_until)
   values(v.id,v.terms_hash,a.id,a.relatie_id,a.contactpersoon_id,true,v.valid_until) returning * into e;
   current_evidence:=true;
  end if;
 end if;
 return jsonb_build_object('versie',v.id,'nummer',v.version_no,'hash',v.terms_hash,'tekst',v.terms,'geldigTot',v.valid_until,'status',case when current_evidence then 'geaccepteerd' else 'akkoord_verplicht' end,'bewijs',case when current_evidence then e.id else null end,'datum',case when current_evidence then e.accepted_at else null end);
end $platform_nda$;

create or replace function bito_portal_private.runtime_own_receipts(p_issuer text,p_subject text,p_after uuid,p_proof uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $own$
declare a bito_portal_private.accounts%rowtype;
begin
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.external_issuer=ac.identity_issuer
 join public.relaties r on r.id=ac.relatie_id and r.soft_deleted_at is null
 join public.relatie_contactpersonen c on c.id=ac.contactpersoon_id and c.relatie_id=ac.relatie_id and bito_portal_private.contact_is_current(ac.relatie_id,ac.contactpersoon_id)
 where ac.identity_issuer=p_issuer and ac.identity_subject=p_subject and ac.status='goedgekeurd';
 if not found then raise exception 'account_not_available' using errcode='42501';end if;
 return bito_portal_private.receipt_history_projection(a.relatie_id,a.id,a.contactpersoon_id,p_after,p_proof);
end $own$;

create or replace function bito_portal_private.runtime_activities(p_issuer text,p_subject text,p_cmd jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a bito_portal_private.accounts%rowtype; cur uuid; k text; cursor_date timestamptz; items jsonb; n integer; next_cursor uuid;
begin
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>4096 then raise exception 'invalid_command';end if;
 if (select count(*) from jsonb_object_keys(p_cmd))<>3 or not(p_cmd ?& array['actie','cursor','type']) or p_cmd->>'actie' is distinct from 'activiteiten' then raise exception 'invalid_command';end if;
 k:=p_cmd->>'type';cur:=(p_cmd->>'cursor')::uuid;
 if k is not null and k not in ('interesse','bezichtiging','bod') then raise exception 'invalid_command';end if;
 select x.* into a from bito_portal_private.accounts x join bito_portal_private.settings s on s.singleton and s.enabled and s.external_issuer=x.identity_issuer join public.relatie_contactpersonen c on c.id=x.contactpersoon_id and c.relatie_id=x.relatie_id and bito_portal_private.contact_is_current(x.relatie_id,x.contactpersoon_id) where x.identity_issuer=p_issuer and x.identity_subject=p_subject and x.status='goedgekeurd';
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

create or replace function bito_portal_private.runtime_contact_control(p_actor uuid,p_relation uuid,p_contact uuid,p_revision integer,p_blocked boolean,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $control$
declare current_revision integer; current_blocked boolean; a record; suspended integer:=0;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_relation is null or p_contact is null or p_revision is null or p_revision<0 or p_revision>=2147483647 or p_blocked is null or p_reason is null or length(btrim(p_reason)) not between 1 and 500 then raise exception 'invalid_contact_control';end if;
 -- Use the same transaction lock as verified account approval/reactivation.
 perform pg_advisory_xact_lock(739128,1);
 if not exists(select 1 from public.relatie_contactpersonen c join public.relaties r on r.id=c.relatie_id and r.soft_deleted_at is null where c.id=p_contact and r.id=p_relation) then raise exception 'contact_scope_conflict';end if;
 select revision,blocked into current_revision,current_blocked from bito_portal_private.contact_access_events where relation_id=p_relation and contact_id=p_contact order by revision desc limit 1;
 current_revision:=coalesce(current_revision,0);current_blocked:=coalesce(current_blocked,false);
 if p_revision<>current_revision or p_blocked=current_blocked then raise exception 'contact_control_conflict';end if;
 if p_blocked then
  for a in select ac.id,ac.revision from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.external_issuer=ac.identity_issuer where ac.relatie_id=p_relation and ac.contactpersoon_id=p_contact and ac.status='goedgekeurd' order by ac.id loop
   perform bito_portal_private.runtime_inbox_transition(p_actor,a.id,a.revision,'opschorten');
   suspended:=suspended+1;
  end loop;
 elsif exists(select 1 from bito_portal_private.accounts where relatie_id=p_relation and contactpersoon_id=p_contact and status='goedgekeurd') then raise exception 'contact_control_conflict';end if;
 insert into bito_portal_private.contact_access_events(relation_id,contact_id,revision,blocked,actor_id,reason)
 values(p_relation,p_contact,current_revision+1,p_blocked,p_actor,btrim(p_reason));
 -- Removing a contact block does NOT reactivate any account.
 return jsonb_build_object('relatieId',p_relation,'contactpersoonId',p_contact,'revision',current_revision+1,'geblokkeerd',p_blocked,'opgeschort',suspended);
end $control$;

create or replace function bito_portal_private.runtime_contact_control_read(p_actor uuid,p_relation uuid,p_contact uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $read$
declare v integer; blocked boolean; n integer;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if not exists(select 1 from public.relatie_contactpersonen c join public.relaties r on r.id=c.relatie_id and r.soft_deleted_at is null where c.id=p_contact and r.id=p_relation) then raise exception 'contact_scope_conflict';end if;
 select revision,e.blocked into v,blocked from bito_portal_private.contact_access_events e where relation_id=p_relation and contact_id=p_contact order by revision desc limit 1;
 select count(*) into n from bito_portal_private.accounts a join bito_portal_private.settings s on s.singleton and s.external_issuer=a.identity_issuer where a.relatie_id=p_relation and a.contactpersoon_id=p_contact and a.status='goedgekeurd';
 return jsonb_build_object('relatieId',p_relation,'contactpersoonId',p_contact,'revision',coalesce(v,0),'geblokkeerd',coalesce(blocked,false),'goedgekeurd',n);
end $read$;

create or replace function bito_portal_private.runtime_approve_verified_source(p_actor uuid,p_cmd jsonb,p_email text)
returns jsonb language plpgsql security definer set search_path='' as $approval$
declare a bito_portal_private.accounts%rowtype; prior bito_portal_private.onboarding_nda_bindings%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>8192 then raise exception 'invalid_review';end if;
 perform pg_advisory_xact_lock(739128,1);
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.external_issuer=ac.identity_issuer where ac.id=(p_cmd->>'accountId')::uuid and ac.status='in_beoordeling' and ac.revision::text=p_cmd->>'expectedRevision' for update of ac;
 if not found then raise exception 'onboarding_review_conflict';end if;
 -- Never carry historic object or fee proofs across a changed legal scope.
 select * into prior from bito_portal_private.onboarding_nda_bindings where account_id=a.id order by approved_revision desc limit 1;
 if found then
  if prior.relation_id::text is distinct from p_cmd->>'relatieId' or prior.contact_id::text is distinct from p_cmd->>'contactpersoonId' or prior.verified_party is distinct from p_cmd->'partij' then raise exception 'onboarding_party_change_review_required';end if;
 elsif exists(select 1 from bito_portal_private.terms_evidence where account_id=a.id) then raise exception 'evidence_review_required';end if;
 perform bito_portal_private.assert_legal_source((p_cmd->>'relatieId')::uuid,(p_cmd->>'contactpersoonId')::uuid,p_cmd->'partij',p_email);
 return bito_portal_private.runtime_approve_onboarding(p_actor,p_cmd,true);
end $approval$;

create or replace function bito_portal_private.runtime_reactivate_verified_source(p_actor uuid,p_cmd jsonb,p_email text)
returns jsonb language plpgsql security definer set search_path='' as $reactivate$
declare a bito_portal_private.accounts%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>8192 then raise exception 'invalid_review';end if;
 perform pg_advisory_xact_lock(739128,1);
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.external_issuer=ac.identity_issuer where ac.id=(p_cmd->>'accountId')::uuid and ac.status='opgeschort' and ac.revision::text=p_cmd->>'expectedRevision' for update of ac;
 if not found then raise exception 'onboarding_review_conflict';end if;
 perform bito_portal_private.assert_legal_source((p_cmd->>'relatieId')::uuid,(p_cmd->>'contactpersoonId')::uuid,p_cmd->'partij',p_email);
 return bito_portal_private.runtime_reactivate_onboarding(p_actor,p_cmd,true);
end $reactivate$;

create or replace function bito_portal_private.runtime_reactivate_onboarding(p_actor uuid,p_cmd jsonb,p_verified boolean)
returns jsonb language plpgsql security definer set search_path='' as $reactivate$
declare a bito_portal_private.accounts%rowtype; b bito_portal_private.onboarding_nda_bindings%rowtype; o bito_portal_private.onboarding_nda_evidence%rowtype; rid uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_verified is distinct from true then raise exception 'applicant_identity_not_verified';end if;
 if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>8192 or (select count(*) from jsonb_object_keys(p_cmd))<>9 or not(p_cmd ?& array['accountId','expectedRevision','registratiebewijs','akkoordbewijs','relatieId','contactpersoonId','partij','ongewijzigdGecontroleerd','referentie']) or p_cmd->'ongewijzigdGecontroleerd' is distinct from 'true'::jsonb or jsonb_typeof(p_cmd->'expectedRevision') is distinct from 'number' or not bito_portal_private.valid_onboarding_party(p_cmd->'partij') or jsonb_typeof(p_cmd->'referentie') is distinct from 'string' or length(trim(p_cmd->>'referentie')) not between 1 and 500 then raise exception 'invalid_review';end if;
 perform pg_advisory_xact_lock(739128,1);
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.external_issuer=ac.identity_issuer where ac.id=(p_cmd->>'accountId')::uuid and ac.status='opgeschort' and ac.revision::text=p_cmd->>'expectedRevision' and ac.revision<2147483647 for update of ac;
 if not found then raise exception 'onboarding_review_conflict';end if;
 select * into b from bito_portal_private.reusable_onboarding_binding(a.id);
 if b.registration_id is null then raise exception 'onboarding_reactivation_unavailable';end if;
 if b.registration_id::text is distinct from p_cmd->>'registratiebewijs' or b.evidence_id::text is distinct from p_cmd->>'akkoordbewijs' or b.relation_id::text is distinct from p_cmd->>'relatieId' or b.contact_id::text is distinct from p_cmd->>'contactpersoonId' or b.verified_party is distinct from p_cmd->'partij' then raise exception 'onboarding_party_conflict';end if;
 select * into strict o from bito_portal_private.onboarding_nda_evidence where id=b.registration_id;
 insert into bito_portal_private.onboarding_reactivations(account_id,registration_id,evidence_id,old_revision,new_revision,reviewed_by,review_reference)
 values(a.id,b.registration_id,b.evidence_id,a.revision,a.revision+1,p_actor,trim(p_cmd->>'referentie')) returning id into rid;
 update bito_portal_private.accounts set status='goedgekeurd',revision=a.revision+1,approved_by=p_actor,approved_at=now(),updated_at=now() where id=a.id and revision=a.revision and status='opgeschort';
 if not found then raise exception 'onboarding_review_conflict';end if;
 insert into bito_portal_private.access_events(account_id,actor_user_id,event_type,account_revision,previous_status,new_status) values(a.id,p_actor,'heractiveerd',a.revision+1,'opgeschort','goedgekeurd');
 return jsonb_build_object('accountId',a.id,'revision',a.revision+1,'status','goedgekeurd','registratiebewijs',b.registration_id,'akkoordbewijs',b.evidence_id,'akkoordOp',o.accepted_at,'heractivatie',rid);
end $reactivate$;

create or replace function bito_portal_private.runtime_reactivation_identity(p_actor uuid,p_account uuid,p_revision integer)
returns jsonb language plpgsql stable security definer set search_path='' as $identity$
declare a bito_portal_private.accounts%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.external_issuer=ac.identity_issuer where ac.id=p_account and ac.revision=p_revision and ac.status='opgeschort';
 if not found then raise exception 'onboarding_review_conflict';end if;
 return jsonb_build_object('issuer',a.identity_issuer,'subject',a.identity_subject);
end $identity$;

create or replace function bito_portal_private.runtime_inbox_rows(p_actor uuid,p_cursor uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $rows$
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 return coalesce((select jsonb_agg(q.item order by q.id) from (
 select a.id,jsonb_build_object('id',a.id,'status',a.status,'revision',a.revision,'relatieId',a.relatie_id,'contactpersoonId',a.contactpersoon_id,'issuer',a.identity_issuer,'subject',a.identity_subject,'naam',coalesce(nullif(left(o.party->>'naam',200),''),'Investeerder')) item
 from bito_portal_private.accounts a join bito_portal_private.settings s on s.singleton and s.external_issuer=a.identity_issuer
 left join lateral(select e.party from bito_portal_private.onboarding_nda_evidence e where e.account_id=a.id order by e.account_revision desc,e.accepted_at desc,e.id desc limit 1) o on true
 where p_cursor is null or a.id>p_cursor order by a.id limit 21) q),'[]'::jsonb);
end $rows$;

create or replace function bito_portal_private.runtime_inbox_transition(p_actor uuid,p_account uuid,p_revision integer,p_action text)
returns jsonb language plpgsql security definer set search_path='' as $transition$
declare expected_status text;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_action not in ('afwijzen','opschorten','intrekken','herbeoordelen') or p_action is null or p_revision is null or p_revision<0 or p_revision>=2147483647 then raise exception 'invalid_review';end if;
 perform pg_advisory_xact_lock(739128,1);
 if not exists(select 1 from bito_portal_private.accounts a join bito_portal_private.settings s on s.singleton and s.external_issuer=a.identity_issuer where a.id=p_account and a.revision=p_revision) then raise exception 'onboarding_review_conflict';end if;
 if not bito_portal_private.runtime_beoordeel(p_actor,p_account,p_revision,p_action,null,null,false) then raise exception 'onboarding_review_conflict';end if;
 expected_status:=case p_action when 'afwijzen' then 'afgewezen' when 'opschorten' then 'opgeschort' when 'intrekken' then 'ingetrokken' else 'in_beoordeling' end;
 return jsonb_build_object('ok',true,'accountId',p_account,'revision',p_revision+1,'status',expected_status);
end $transition$;

create or replace function bito_portal_private.runtime_request_onboarding_correction(p_actor uuid,p_cmd jsonb)
returns jsonb language plpgsql security definer set search_path='' as $correct$
declare a bito_portal_private.accounts%rowtype; o bito_portal_private.onboarding_nda_evidence%rowtype; correction uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>4096 or (select count(*) from jsonb_object_keys(p_cmd))<>5 or not(p_cmd ?& array['accountId','expectedRevision','bewijs','reden','referentie']) or jsonb_typeof(p_cmd->'expectedRevision') is distinct from 'number' or jsonb_typeof(p_cmd->'reden') is distinct from 'string' or p_cmd->>'reden' not in ('partijgegevens','vertegenwoordiger','bevoegdheid','overig') or jsonb_typeof(p_cmd->'referentie') is distinct from 'string' or length(trim(p_cmd->>'referentie')) not between 1 and 500 then raise exception 'invalid_review';end if;
 perform pg_advisory_xact_lock(739128,1);
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.external_issuer=ac.identity_issuer where ac.id=(p_cmd->>'accountId')::uuid and ac.status='in_beoordeling' and ac.revision::text=p_cmd->>'expectedRevision' and ac.revision<2147483647 for update of ac;
 if not found then raise exception 'onboarding_review_conflict';end if;
 select * into o from bito_portal_private.onboarding_nda_evidence where account_id=a.id and account_revision=a.revision order by (version_id=(select v.id from bito_portal_private.terms_versions v where v.kind='platform_nda' and v.valid_from<=now() order by v.version_no desc limit 1)) desc nulls last,accepted_at desc,id desc limit 1;
 if not found or o.id::text is distinct from p_cmd->>'bewijs' or exists(select 1 from bito_portal_private.onboarding_nda_bindings b where b.registration_id=o.id) then raise exception 'onboarding_review_conflict';end if;
 insert into bito_portal_private.onboarding_corrections(account_id,registration_id,old_revision,new_revision,reason,reference,requested_by) values(a.id,o.id,a.revision,a.revision+1,p_cmd->>'reden',trim(p_cmd->>'referentie'),p_actor) returning id into correction;
 update bito_portal_private.accounts set revision=a.revision+1,updated_at=now() where id=a.id and revision=a.revision and status='in_beoordeling';
 if not found then raise exception 'onboarding_review_conflict';end if;
 insert into bito_portal_private.access_events(account_id,actor_user_id,event_type,account_revision,previous_status,new_status) values(a.id,p_actor,'registratie_correctie',a.revision+1,'in_beoordeling','in_beoordeling');
 return jsonb_build_object('accountId',a.id,'revision',a.revision+1,'status','in_beoordeling','vervangenBewijs',o.id,'correctie',correction);
end $correct$;

create or replace function bito_portal_private.runtime_onboarding_nda(p_issuer text,p_subject text,p_cmd jsonb)
returns jsonb language plpgsql security definer set search_path='' as $onboarding$
declare a bito_portal_private.accounts%rowtype; v bito_portal_private.terms_versions%rowtype; e bito_portal_private.onboarding_nda_evidence%rowtype; act text:=p_cmd->>'actie'; correction_reason text;
begin
 if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>8192 then raise exception 'invalid_command';end if;
 if act='lezen' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>1 then raise exception 'invalid_command';end if;
 elsif act='bevestigen' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>7 or not(p_cmd ?& array['actie','versie','hash','accountRevision','partij','bevoegd','akkoord']) or p_cmd->'bevoegd' is distinct from 'true'::jsonb or p_cmd->'akkoord' is distinct from 'true'::jsonb or not bito_portal_private.valid_onboarding_party(p_cmd->'partij') or jsonb_typeof(p_cmd->'accountRevision') is distinct from 'number' then raise exception 'invalid_command';end if;
 else raise exception 'invalid_command';end if;
 perform pg_advisory_xact_lock(739128,1);
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.external_issuer=ac.identity_issuer
 where ac.identity_issuer=p_issuer and ac.identity_subject=p_subject and ac.status='in_beoordeling';
 if not found then raise exception 'account_not_available' using errcode='42501';end if;
 select * into v from bito_portal_private.terms_versions where kind='platform_nda' and valid_from<=now() order by version_no desc limit 1;
 if not found or not exists(select 1 from bito_portal_private.platform_document_activations x where x.terms_id=v.id) or (v.valid_until is not null and v.valid_until<=now()) or exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id) then raise exception 'terms_not_available';end if;
 select * into e from bito_portal_private.onboarding_nda_evidence where account_id=a.id and account_revision=a.revision and version_id=v.id;
 if act='bevestigen' then
  if p_cmd->>'versie' is distinct from v.id::text or p_cmd->>'hash' is distinct from v.terms_hash or p_cmd->>'accountRevision' is distinct from a.revision::text then raise exception 'terms_revision_conflict';end if;
  if e.id is not null and e.party is distinct from p_cmd->'partij' then raise exception 'onboarding_party_conflict';end if;
  if e.id is null then
   insert into bito_portal_private.onboarding_nda_evidence(account_id,account_revision,version_id,terms_hash,party,authority_attested)
   values(a.id,a.revision,v.id,v.terms_hash,p_cmd->'partij',true) returning * into e;
  end if;
 end if;
 if e.id is null then select c.reason into correction_reason from bito_portal_private.onboarding_corrections c where c.account_id=a.id and c.new_revision=a.revision;end if;
 return jsonb_build_object('status',case when e.id is null then 'akkoord_verplicht' else 'registratieakkoord' end,
 'accountRevision',a.revision,'versie',v.id,'nummer',v.version_no,'hash',v.terms_hash,'tekst',v.terms,'geldigTot',v.valid_until,'bewijs',e.id,'datum',e.accepted_at,'partij',e.party,'toegang',false)||case when correction_reason is not null then jsonb_build_object('correctieReden',correction_reason) else '{}'::jsonb end;
end $onboarding$;

create or replace function bito_portal_private.runtime_onboarding_review_identity(p_actor uuid,p_account uuid,p_revision integer)
returns jsonb language plpgsql stable security definer set search_path='' as $identity$
declare a bito_portal_private.accounts%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.external_issuer=ac.identity_issuer where ac.id=p_account and ac.revision=p_revision and ac.status='in_beoordeling';
 if not found then raise exception 'onboarding_review_conflict';end if;
 return jsonb_build_object('issuer',a.identity_issuer,'subject',a.identity_subject);
end $identity$;

create or replace function bito_portal_private.runtime_registreer(p_issuer text,p_subject text)
returns uuid language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from bito_portal_private.settings where singleton and enabled and external_issuer=p_issuer) then
  raise exception 'issuer_or_portal_denied' using errcode='42501';
 end if;
 return bito_portal_private.registreer_account(p_issuer,p_subject);
end $$;
