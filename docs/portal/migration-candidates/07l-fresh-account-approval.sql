-- Review-only fresh account onboarding. Trusted identity transport remains mandatory.
create function bito_portal_private.valid_onboarding_party(p jsonb)
returns boolean language plpgsql immutable security invoker set search_path='' as $party$
declare k text; maxlen integer;
begin
 if jsonb_typeof(p) is distinct from 'object' or (select count(*) from jsonb_object_keys(p))<>5 or not(p ?& array['naam','adres','land','registratienummer','vertegenwoordiger']) then return false;end if;
 foreach k in array array['naam','adres','land','registratienummer','vertegenwoordiger'] loop
  maxlen:=case k when 'adres' then 300 when 'land' then 100 when 'registratienummer' then 100 else 200 end;
  if jsonb_typeof(p->k) is distinct from 'string' or length(trim(p->>k)) not between 1 and maxlen or p->>k is distinct from trim(p->>k) then return false;end if;
 end loop;
 return true;
end $party$;

create function bito_portal_private.runtime_onboarding_nda(p_issuer text,p_subject text,p_cmd jsonb)
returns jsonb language plpgsql set search_path='' as $onboarding$
declare a bito_portal_private.accounts%rowtype; v bito_portal_private.terms_versions%rowtype; e bito_portal_private.onboarding_nda_evidence%rowtype; act text:=p_cmd->>'actie';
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
 return jsonb_build_object('status',case when e.id is null then 'akkoord_verplicht' else 'registratieakkoord' end,
 'accountRevision',a.revision,'versie',v.id,'nummer',v.version_no,'hash',v.terms_hash,'tekst',v.terms,'geldigTot',v.valid_until,'bewijs',e.id,'datum',e.accepted_at,'partij',e.party,'toegang',false);
end $onboarding$;

create function bito_portal_private.assert_legal_source(p_relation uuid,p_contact uuid,p_party jsonb,p_email text)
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

create function bito_portal_private.runtime_approve_onboarding(p_actor uuid,p_cmd jsonb,p_verified boolean)
returns jsonb language plpgsql set search_path='' as $approve$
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

create function bito_portal_private.reusable_onboarding_binding(p_account uuid)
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

create function bito_portal_private.runtime_reactivation_read(p_actor uuid,p_account uuid)
returns jsonb language plpgsql stable set search_path='' as $read$
declare a bito_portal_private.accounts%rowtype; b bito_portal_private.onboarding_nda_bindings%rowtype; o bito_portal_private.onboarding_nda_evidence%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 select * into a from bito_portal_private.accounts where id=p_account and status='opgeschort';
 if not found then raise exception 'onboarding_review_conflict';end if;
 select * into b from bito_portal_private.reusable_onboarding_binding(a.id);
 if b.registration_id is not null then select * into o from bito_portal_private.onboarding_nda_evidence where id=b.registration_id;end if;
 return jsonb_build_object('accountId',a.id,'revision',a.revision,'bewijs',case when b.registration_id is null then null else jsonb_build_object('registratiebewijs',b.registration_id,'akkoordbewijs',b.evidence_id,'relatieId',b.relation_id,'contactpersoonId',b.contact_id,'partij',b.verified_party,'datum',o.accepted_at,'versie',o.version_id,'hash',o.terms_hash) end);
end $read$;

create function bito_portal_private.runtime_reactivation_identity(p_actor uuid,p_account uuid,p_revision integer)
returns jsonb language plpgsql stable set search_path='' as $identity$
declare a bito_portal_private.accounts%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.external_issuer=ac.identity_issuer where ac.id=p_account and ac.revision=p_revision and ac.status='opgeschort';
 if not found then raise exception 'onboarding_review_conflict';end if;
 return jsonb_build_object('issuer',a.identity_issuer,'subject',a.identity_subject);
end $identity$;

create function bito_portal_private.runtime_reactivate_onboarding(p_actor uuid,p_cmd jsonb,p_verified boolean)
returns jsonb language plpgsql set search_path='' as $reactivate$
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

create function bito_portal_private.runtime_approve_verified_source(p_actor uuid,p_cmd jsonb,p_email text)
returns jsonb language plpgsql set search_path='' as $approval$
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

create function bito_portal_private.runtime_reactivate_verified_source(p_actor uuid,p_cmd jsonb,p_email text)
returns jsonb language plpgsql set search_path='' as $reactivate$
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

create or replace function bito_portal_private.require_onboarding_binding()
returns trigger language plpgsql set search_path='' as $guard$
begin
 if new.status='goedgekeurd' and (old.status is distinct from new.status or old.revision is distinct from new.revision or old.relatie_id is distinct from new.relatie_id or old.contactpersoon_id is distinct from new.contactpersoon_id) then
  if not exists(select 1 from bito_portal_private.onboarding_nda_bindings b
   join bito_portal_private.onboarding_nda_evidence o on o.id=b.registration_id
   join bito_portal_private.terms_evidence e on e.id=b.evidence_id
   where b.account_id=new.id and b.approved_revision=new.revision and b.relation_id=new.relatie_id and b.contact_id=new.contactpersoon_id and b.reviewed_by=new.approved_by
   and o.account_id=new.id and o.account_revision=old.revision and o.version_id=e.version_id and o.terms_hash=e.terms_hash and o.accepted_at=e.accepted_at
   and e.account_id=new.id and e.relation_id=new.relatie_id and e.contact_id=new.contactpersoon_id) and not exists(select 1 from bito_portal_private.onboarding_reactivations x join bito_portal_private.onboarding_nda_bindings b on b.registration_id=x.registration_id and b.evidence_id=x.evidence_id where old.status='opgeschort' and x.account_id=new.id and x.old_revision=old.revision and x.new_revision=new.revision and x.reviewed_by=new.approved_by and b.account_id=new.id and b.relation_id=new.relatie_id and b.contact_id=new.contactpersoon_id and old.relatie_id=new.relatie_id and old.contactpersoon_id=new.contactpersoon_id) then raise exception 'onboarding_binding_required';end if;
 end if;
 return new;
end $guard$;
revoke all on function bito_portal_private.valid_onboarding_party(jsonb),bito_portal_private.runtime_onboarding_nda(text,text,jsonb),bito_portal_private.assert_legal_source(uuid,uuid,jsonb,text),bito_portal_private.runtime_approve_onboarding(uuid,jsonb,boolean),bito_portal_private.reusable_onboarding_binding(uuid),bito_portal_private.runtime_reactivation_read(uuid,uuid),bito_portal_private.runtime_reactivation_identity(uuid,uuid,integer),bito_portal_private.runtime_reactivate_onboarding(uuid,jsonb,boolean),bito_portal_private.runtime_approve_verified_source(uuid,jsonb,text),bito_portal_private.runtime_reactivate_verified_source(uuid,jsonb,text),bito_portal_private.require_onboarding_binding() from public,anon,authenticated,service_role;
