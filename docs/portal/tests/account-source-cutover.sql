\set ON_ERROR_STOP on
-- Rehearsal of the account/source portion of the migration, NOT deployable SQL.
-- Installed after historical fixtures. Earlier offer/terms paths still require
-- separate reconciliation. No changes to the CRM table definitions.
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
grant select(id,soft_deleted_at) on public.relaties to portal_ci_executor;
create policy account_status_relation_source on public.relaties for select to portal_ci_executor using(true);
grant select(bedrijfsnaam) on public.relaties to portal_ci_receipt_executor;
grant select(naam) on public.relatie_contactpersonen to portal_ci_receipt_executor;
grant execute on function bito_portal_private.contact_is_blocked(uuid,uuid) to portal_ci_executor,portal_ci_receipt_executor;
create or replace function bito_portal_private.assert_legal_source(p_relation uuid,p_contact uuid,p_party jsonb,p_email text)
returns void language plpgsql security invoker set search_path='' as $source$
declare r record; c record; actual jsonb; k text;
begin
 if not bito_portal_private.valid_onboarding_party(p_party) or p_email is null or length(p_email)>254 or p_email<>lower(btrim(p_email)) or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'applicant_identity_not_verified';end if;
 -- Lock relation then contact until the enclosing approval transaction ends.
 select x.bedrijfsnaam,x.kvk_nummer,x.vestigingsadres,x.vestigingspostcode,x.vestigingsplaats,x.vestigingsland into r from public.relaties x where x.id=p_relation and x.soft_deleted_at is null for share of x;
 if not found then raise exception 'onboarding_party_conflict';end if;
 select x.naam,x.email into c from public.relatie_contactpersonen x where x.id=p_contact and x.relatie_id=p_relation and not bito_portal_private.contact_is_blocked(p_relation,p_contact) for share of x;
 if not found or lower(btrim(coalesce(c.email,''))) is distinct from p_email then raise exception 'onboarding_party_conflict';end if;
 if bito_portal_private.normalize_legal_source(r.vestigingsadres)='' or bito_portal_private.normalize_legal_source(r.vestigingspostcode)='' or bito_portal_private.normalize_legal_source(r.vestigingsplaats)='' then raise exception 'onboarding_party_conflict';end if;
 actual:=jsonb_build_object('naam',r.bedrijfsnaam,'registratienummer',r.kvk_nummer,'adres',r.vestigingsadres||' '||r.vestigingspostcode||' '||r.vestigingsplaats,'land',r.vestigingsland,'vertegenwoordiger',c.naam);
 foreach k in array array['naam','registratienummer','adres','land','vertegenwoordiger'] loop
  if bito_portal_private.normalize_legal_source(actual->>k)='' or bito_portal_private.normalize_legal_source(actual->>k) is distinct from bito_portal_private.normalize_legal_source(p_party->>k) then raise exception 'onboarding_party_conflict';end if;
 end loop;
end $source$;

create or replace function bito_portal_private.runtime_inbox_contacts(p_actor uuid,p_account uuid,p_revision integer,p_email text)
returns jsonb language plpgsql stable security definer set search_path='' as $contacts$
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if not exists(select 1 from bito_portal_private.accounts a join bito_portal_private.settings s on s.singleton and s.test_issuer=a.identity_issuer where a.id=p_account and a.revision=p_revision) then raise exception 'onboarding_review_conflict';end if;
 if p_email is null or length(p_email)>254 or p_email<>lower(btrim(p_email)) or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then return '[]'::jsonb;end if;
 return coalesce((select jsonb_agg(q.item order by q.id) from (
 select c.id,jsonb_build_object('relatieId',r.id,'contactpersoonId',c.id,'label',left(r.bedrijfsnaam||' — '||c.naam,500)) item
 from public.relatie_contactpersonen c join public.relaties r on r.id=c.relatie_id and r.soft_deleted_at is null
 where not bito_portal_private.contact_is_blocked(r.id,c.id) and lower(trim(c.email))=p_email and nullif(trim(c.naam),'') is not null and nullif(trim(r.bedrijfsnaam),'') is not null order by c.id limit 11) q),'[]'::jsonb);
end $contacts$;

create or replace function bito_portal_private.runtime_live_access(p_issuer text,p_subject text,p_email text)
returns boolean language sql stable security definer set search_path='' as $access$
 select exists(
 select 1 from bito_portal_private.accounts a
 join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=a.identity_issuer
 join public.relaties r on r.id=a.relatie_id and r.soft_deleted_at is null
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and not bito_portal_private.contact_is_blocked(r.id,c.id)
 join lateral(select b.relation_id,b.contact_id,b.verified_party from bito_portal_private.onboarding_nda_bindings b where b.account_id=a.id order by b.approved_revision desc limit 1) b on b.relation_id=r.id and b.contact_id=c.id
 where a.identity_issuer=p_issuer and a.identity_subject=p_subject and a.status='goedgekeurd'
 and p_email is not null and length(p_email) between 1 and 254 and p_email=lower(btrim(p_email)) and p_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
 and lower(btrim(c.email))=p_email
 and bito_portal_private.normalize_legal_source(r.vestigingsadres)<>''
 and bito_portal_private.normalize_legal_source(r.vestigingspostcode)<>''
 and bito_portal_private.normalize_legal_source(r.vestigingsplaats)<>''
 and not exists(select 1 from (values
 ('naam',r.bedrijfsnaam),('registratienummer',r.kvk_nummer),('adres',r.vestigingsadres||' '||r.vestigingspostcode||' '||r.vestigingsplaats),('land',r.vestigingsland),('vertegenwoordiger',c.naam)
 ) x(k,v) where bito_portal_private.normalize_legal_source(x.v)='' or bito_portal_private.normalize_legal_source(x.v) is distinct from bito_portal_private.normalize_legal_source(b.verified_party->>x.k))
 )
$access$;

create or replace function bito_portal_private.runtime_approve_onboarding(p_actor uuid,p_cmd jsonb,p_verified boolean)
returns jsonb language plpgsql security definer set search_path='' as $approve$
declare a bito_portal_private.accounts%rowtype; o bito_portal_private.onboarding_nda_evidence%rowtype; v bito_portal_private.terms_versions%rowtype; e uuid; rel uuid; contact uuid; previous bito_portal_private.terms_evidence%rowtype; prior bito_portal_private.onboarding_nda_bindings%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_verified is distinct from true then raise exception 'applicant_identity_not_verified';end if;
 if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>8192 or (select count(*) from jsonb_object_keys(p_cmd))<>(case when p_cmd ? 'vervangAkkoordbewijs' then 10 else 9 end) or not(p_cmd ?& array['accountId','expectedRevision','bewijs','relatieId','contactpersoonId','partij','bevoegdheidGecontroleerd','partijGecontroleerd','referentie']) or p_cmd->'bevoegdheidGecontroleerd' is distinct from 'true'::jsonb or p_cmd->'partijGecontroleerd' is distinct from 'true'::jsonb or not bito_portal_private.valid_onboarding_party(p_cmd->'partij') or jsonb_typeof(p_cmd->'referentie') is distinct from 'string' or length(trim(p_cmd->>'referentie')) not between 1 and 500 then raise exception 'invalid_review';end if;
 perform pg_advisory_xact_lock(739128,1);
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=ac.identity_issuer where ac.id=(p_cmd->>'accountId')::uuid and ac.status='in_beoordeling' and ac.revision::text=p_cmd->>'expectedRevision' for update of ac;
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
 join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=a.identity_issuer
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

create or replace function bito_portal_private.snapshot_terms_party()
returns trigger language plpgsql security definer set search_path='' as $snapshot$
begin
 select r.bedrijfsnaam,c.naam into new.party_snapshot,new.contact_snapshot
 from public.relaties r join public.relatie_contactpersonen c on c.relatie_id=r.id and not bito_portal_private.contact_is_blocked(r.id,c.id)
 where r.id=new.relation_id and c.id=new.contact_id and r.soft_deleted_at is null;
 if new.party_snapshot is null or length(trim(new.party_snapshot)) not between 1 and 250 or new.contact_snapshot is null or length(trim(new.contact_snapshot)) not between 1 and 250 then raise exception 'terms_not_available';end if;
 return new;
end $snapshot$;

create or replace function bito_portal_private.runtime_account_status(p_issuer text,p_subject text)
returns table(status text,toegang boolean)
language plpgsql security definer set search_path='' as $$
declare v_account uuid;
begin
 v_account:=bito_portal_private.runtime_registreer(p_issuer,p_subject);
 return query
 select a.status, (a.status='goedgekeurd' and exists(
   select 1 from public.relatie_contactpersonen c join public.relaties r on r.id=c.relatie_id and r.soft_deleted_at is null
   where c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and not bito_portal_private.contact_is_blocked(r.id,c.id)
 )) from bito_portal_private.accounts a where a.id=v_account;
end $$;
-- Account-path functions now have no read dependency on these artificial CRM columns.
revoke select(label) on public.relaties,public.relatie_contactpersonen from portal_ci_onboarding_review_executor,portal_ci_receipt_executor;
revoke select(portal_ci_actief) on public.relatie_contactpersonen from portal_ci_onboarding_review_executor,portal_ci_inbox_executor,portal_ci_live_access_executor,portal_ci_executor;
-- Receipt executor retains the old active predicate grant for the historical
-- own-receipt route until the terms/read-path reconciliation is complete.
commit;
