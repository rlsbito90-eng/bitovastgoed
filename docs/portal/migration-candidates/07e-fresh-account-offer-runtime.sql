-- REVIEW CANDIDATE 07e: fresh account, versioned terms, offer and artifact functions.
-- Owner-only rollback rehearsal, dependency-ordered after 07a-d.
-- No operational grants, provider verification, credentials or activation.
-- HTTP session verification and least-privilege worker tests remain separate gates.
create function bito_portal_private.normalize_legal_source(p text)
returns text language sql immutable security invoker set search_path='' as $norm$
 select normalize(btrim(regexp_replace(coalesce(p,''),'[[:space:]]+',' ','g')),NFC)
$norm$;
revoke all on function bito_portal_private.normalize_legal_source(text) from public,anon,authenticated,service_role;

create function bito_portal_private.contact_is_current(p_relation uuid,p_contact uuid)
returns boolean language sql stable set search_path='' as $current$
 select exists(select 1 from public.relatie_contactpersonen c
 join public.relaties r on r.id=c.relatie_id and r.soft_deleted_at is null
 where c.id=p_contact and r.id=p_relation
 and not bito_portal_private.contact_is_blocked(r.id,c.id))
$current$;
revoke all on function bito_portal_private.contact_is_current(uuid,uuid) from public,anon,authenticated,service_role;

create function bito_portal_private.runtime_live_access(p_issuer text,p_subject text,p_email text)
returns boolean language sql stable set search_path='' as $access$
 select exists(
 select 1 from bito_portal_private.accounts a
 join bito_portal_private.settings s on s.singleton and s.enabled and s.external_issuer=a.identity_issuer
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
revoke all on function bito_portal_private.runtime_live_access(text,text,text) from public,anon,authenticated,service_role;

create function bito_portal_private.eligible_offers_internal(p_issuer text,p_subject text,p_after uuid,p_detail uuid,p_limit integer)
returns table(id uuid,revision integer,titel text,regio text,vastgoedtype text,samenvatting text,
 vraagprijs numeric,jaarhuur numeric,oppervlakte numeric,verhuursituatie text,strategie text)
language sql stable set search_path='' as $$
 select p.id,v.revision,v.titel,v.regio,v.vastgoedtype,v.samenvatting,v.vraagprijs,v.jaarhuur,v.oppervlakte,v.verhuursituatie,v.strategie
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.external_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 50 and (p_detail is null or (p_after is null and p.id=p_detail))
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))
 order by p.id limit least(greatest(coalesce(p_limit,0),0),50)
$$;
revoke all on function bito_portal_private.eligible_offers_internal(text,text,uuid,uuid,integer) from public,anon,authenticated,service_role;

create function bito_portal_private.current_object_terms(p_version uuid,p_account uuid,p_relation uuid,p_contact uuid)
returns uuid language sql stable security invoker set search_path='' as $current_proof$
 select e.id from bito_portal_private.terms_evidence e
 join bito_portal_private.terms_versions v on v.id=e.version_id and v.terms_hash=e.terms_hash
 where e.version_id=p_version and e.account_id=p_account and e.relation_id=p_relation and e.contact_id=p_contact
 and v.valid_from<=now() and (v.valid_until is null or v.valid_until>now())
 and e.authority_attested and e.accepted_at>=v.valid_from and e.accepted_at<=now()
 and (e.valid_until is null or e.valid_until>now())
 and not exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id)
 and not exists(select 1 from bito_portal_private.terms_evidence_withdrawals w where w.evidence_id=e.id)
$current_proof$;
revoke all on function bito_portal_private.current_object_terms(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;

create function bito_portal_private.versioned_agreement_status(p_issuer text,p_subject text,p_id uuid,p_revision integer,p_action text)
returns text language plpgsql stable set search_path='' as $versioned_gate$
declare a bito_portal_private.accounts%rowtype;
 pin bito_portal_private.terms_release_pins%rowtype;
 current_platform uuid; v_id uuid;
begin
 if p_id is null or p_revision is null or p_revision<1 or p_action is null or p_action not in ('detail','media','brochure','interesse','introductie','bezichtiging','bod') then return 'geen_toegang';end if;
 if not exists(select 1 from bito_portal_private.eligible_offers_internal(p_issuer,p_subject,null,p_id,1) x where x.id=p_id and x.revision=p_revision) then return 'geen_toegang';end if;
 select ac.* into a from bito_portal_private.accounts ac join public.relaties r on r.id=ac.relatie_id and r.soft_deleted_at is null where ac.identity_issuer=p_issuer and ac.identity_subject=p_subject and ac.status='goedgekeurd';
 if not found then return 'geen_toegang';end if;
 select * into pin from bito_portal_private.terms_release_pins where publication_id=p_id and revision=p_revision;
 if not found then return 'niet_ingesteld';end if;
 -- No fallback to an older platform version after expiry or withdrawal.
 select id into current_platform from bito_portal_private.terms_versions where kind='platform_nda' and object_id is null and valid_from<=now() order by version_no desc limit 1;
 if current_platform is distinct from pin.platform_version then return 'niet_ingesteld';end if;
 foreach v_id in array array[pin.platform_version,pin.object_nda_version,pin.buyer_fee_version] loop
  if v_id is not null and not exists(
   select 1 from bito_portal_private.terms_versions v
   where v.id=v_id and v.valid_from<=now() and (v.valid_until is null or v.valid_until>now())
   and not exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id)
  ) then return 'niet_ingesteld';end if;
 end loop;
 if bito_portal_private.current_object_terms(pin.platform_version,a.id,a.relatie_id,a.contactpersoon_id) is null then return 'platform_nda_verplicht';end if;
 if pin.object_nda_version is not null and bito_portal_private.current_object_terms(pin.object_nda_version,a.id,a.relatie_id,a.contactpersoon_id) is null then return 'object_nda_verplicht';end if;
 if pin.buyer_fee_version is not null and p_action=any(pin.fee_actions) and bito_portal_private.current_object_terms(pin.buyer_fee_version,a.id,a.relatie_id,a.contactpersoon_id) is null then return 'fee_verplicht';end if;
 return 'toegestaan';
end $versioned_gate$;
revoke all on function bito_portal_private.versioned_agreement_status(text,text,uuid,integer,text) from public,anon,authenticated,service_role;

create function bito_portal_private.runtime_offers(p_issuer text,p_subject text,p_after uuid,p_detail uuid,p_limit integer)
returns table(id uuid,revision integer,titel text,regio text,vastgoedtype text,samenvatting text,
 vraagprijs numeric,jaarhuur numeric,oppervlakte numeric,verhuursituatie text,strategie text)
language sql stable set search_path='' as $$
 select p.id,v.revision,v.titel,v.regio,v.vastgoedtype,v.samenvatting,v.vraagprijs,v.jaarhuur,v.oppervlakte,v.verhuursituatie,v.strategie
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.external_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 50 and (p_detail is null or (p_after is null and p.id=p_detail))
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))

 and bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p.id,v.revision,'detail')='toegestaan'
 order by p.id limit least(greatest(coalesce(p_limit,0),0),50)
$$;
revoke all on function bito_portal_private.runtime_offers(text,text,uuid,uuid,integer) from public,anon,authenticated,service_role;

create function bito_portal_private.runtime_locked_offers(p_issuer text,p_subject text,p_after uuid,p_detail uuid,p_limit integer)
returns table(id uuid,revision integer)
language sql stable set search_path='' as $$
 select p.id,v.revision
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.external_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 50 and (p_detail is null or (p_after is null and p.id=p_detail))
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))

 and bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p.id,v.revision,'detail')='object_nda_verplicht'
 order by p.id limit least(greatest(coalesce(p_limit,0),0),50)
$$;
revoke all on function bito_portal_private.runtime_locked_offers(text,text,uuid,uuid,integer) from public,anon,authenticated,service_role;

create function bito_portal_private.runtime_platform_nda(p_issuer text,p_subject text,p_command jsonb)
returns jsonb language plpgsql set search_path='' as $platform_nda$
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
revoke all on function bito_portal_private.runtime_platform_nda(text,text,jsonb) from public,anon,authenticated,service_role;

create function bito_portal_private.runtime_object_terms(p_issuer text,p_subject text,p_command jsonb)
returns jsonb language plpgsql set search_path='' as $object_terms$
declare action text:=p_command->>'actie'; k text:=p_command->>'soort'; p uuid; rev integer;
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
 perform pg_advisory_xact_lock(739128,1);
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
revoke all on function bito_portal_private.runtime_object_terms(text,text,jsonb) from public,anon,authenticated,service_role;

create function bito_portal_private.runtime_media_manifest(p_issuer text,p_subject text,p_publication uuid,p_revision integer)
returns table(id uuid,type text,titel text,mime text,bytes integer,hoofdfoto boolean)
language sql stable set search_path='' as $$
 select m.id,m.media_type,m.titel,a.mime,octet_length(a.data),m.hoofdfoto
 from bito_portal_private.runtime_offers(p_issuer,p_subject,null,p_publication,1) p
 join bito_portal_private.media_releases m on m.publication_id=p.id and m.revision=p.revision
 join bito_portal_private.prepared_media a on a.id=m.asset_id and a.active and a.digest=m.digest and bito_portal_private.prepared_media_source_current(a.id,a.object_id,m.digest)
 where p.revision=p_revision order by m.position
$$;
revoke all on function bito_portal_private.runtime_media_manifest(text,text,uuid,integer) from public,anon,authenticated,service_role;

create function bito_portal_private.runtime_brochure(p_issuer text,p_subject text,p_publication uuid,p_revision integer)
returns table(data bytea) language sql stable set search_path='' as $$
 select b.data
 from bito_portal_private.runtime_offers(p_issuer,p_subject,null,p_publication,1) p
 join bito_portal_private.released_brochures b on b.publication_id=p.id and b.revision=p.revision and b.active
 where p.revision=p_revision
 and not exists(select 1 from bito_portal_private.media_releases m
  left join bito_portal_private.prepared_media a on a.id=m.asset_id and a.active and a.digest=m.digest and bito_portal_private.prepared_media_source_current(a.id,a.object_id,m.digest)
  where m.publication_id=p.id and m.revision=p.revision and a.id is null)
$$;
revoke all on function bito_portal_private.runtime_brochure(text,text,uuid,integer) from public,anon,authenticated,service_role;

create function bito_portal_private.runtime_media_bytes(p_issuer text,p_subject text,p_publication uuid,p_revision integer,p_media uuid)
returns table(mime text,data bytea) language sql stable set search_path='' as $$
 select a.mime,a.data
 from bito_portal_private.runtime_media_manifest(p_issuer,p_subject,p_publication,p_revision) visible
 join bito_portal_private.media_releases m on m.id=visible.id
 join bito_portal_private.prepared_media a on a.id=m.asset_id and a.active and a.digest=m.digest
 where visible.id=p_media
$$;
revoke all on function bito_portal_private.runtime_media_bytes(text,text,uuid,integer,uuid) from public,anon,authenticated,service_role;

create function bito_portal_private.runtime_offer_detail(p_issuer text,p_subject text,p_id uuid)
returns jsonb language sql stable set search_path='' as $$
 select to_jsonb(o)||jsonb_build_object('presentatie',v.kenmerken||jsonb_build_object('media',coalesce((select jsonb_agg(to_jsonb(m)) from bito_portal_private.runtime_media_manifest(p_issuer,p_subject,o.id,o.revision) m),'[]'::jsonb)),
 'brochureBeschikbaar',exists(select 1 from bito_portal_private.runtime_brochure(p_issuer,p_subject,o.id,o.revision)))
 from bito_portal_private.runtime_offers(p_issuer,p_subject,null,p_id,1) o
 join bito_portal_private.publication_versions v on v.publication_id=o.id and v.revision=o.revision
 where p_id is not null
$$;
revoke all on function bito_portal_private.runtime_offer_detail(text,text,uuid) from public,anon,authenticated,service_role;

create function bito_portal_private.runtime_v1_offer_page(p_issuer text,p_subject text,p_email text,p_after uuid,p_limit integer)
returns table(item jsonb) language sql stable set search_path='' as $page$
 select to_jsonb(o)||jsonb_build_object('presentatie',jsonb_build_object(
 'oppervlakteType',v.kenmerken->'oppervlakteType','huurgrondslag',v.kenmerken->'huurgrondslag',
 'prijsconditie',v.kenmerken->'prijsconditie','peildatum',v.kenmerken->'peildatum',
 'rendementsbasisBevestigd',coalesce(v.kenmerken->'rendementsbasisBevestigd','false'::jsonb),
 'media',case when bito_portal_private.versioned_agreement_status(p_issuer,p_subject,o.id,o.revision,'media')='toegestaan'
 then coalesce((select jsonb_agg(to_jsonb(m)) from bito_portal_private.runtime_media_manifest(p_issuer,p_subject,o.id,o.revision) m where m.type='foto' and m.hoofdfoto),'[]'::jsonb)
 else '[]'::jsonb end))
 from (
 select p.id,v.revision,v.titel,v.regio,v.vastgoedtype,v.samenvatting,v.vraagprijs,v.jaarhuur,v.oppervlakte,v.verhuursituatie,v.strategie
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.external_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 25
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))


 and bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email)
 and bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p.id,v.revision,'detail')='toegestaan'
 order by p.id limit least(greatest(coalesce(p_limit,0),0),25)
 ) o join bito_portal_private.publication_versions v on v.publication_id=o.id and v.revision=o.revision order by o.id
$page$;
revoke all on function bito_portal_private.runtime_v1_offer_page(text,text,text,uuid,integer) from public,anon,authenticated,service_role;

create function bito_portal_private.runtime_v1_locked_page(p_issuer text,p_subject text,p_email text,p_after uuid,p_limit integer)
returns table(id uuid,revision integer) language sql stable set search_path='' as $locked$
 select p.id,v.revision
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.external_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 25
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))


 and bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email)

 and bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p.id,v.revision,'detail')='object_nda_verplicht'
 order by p.id limit least(greatest(coalesce(p_limit,0),0),25)
$locked$;
revoke all on function bito_portal_private.runtime_v1_locked_page(text,text,text,uuid,integer) from public,anon,authenticated,service_role;

create function bito_portal_private.runtime_v1_offer_detail(p_issuer text,p_subject text,p_email text,p_id uuid)
returns jsonb language sql stable set search_path='' as $detail$
 select jsonb_set(jsonb_set(d.item,'{presentatie,media}',case when bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p_id,(d.item->>'revision')::integer,'media')='toegestaan' then coalesce(d.item#>'{presentatie,media}','[]'::jsonb) else '[]'::jsonb end),'{brochureBeschikbaar}',case when bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p_id,(d.item->>'revision')::integer,'brochure')='toegestaan' then coalesce(d.item->'brochureBeschikbaar','false'::jsonb) else 'false'::jsonb end)
 from (select bito_portal_private.runtime_offer_detail(p_issuer,p_subject,p_id) item) d
 where d.item is not null and bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email)
 and bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p_id,(d.item->>'revision')::integer,'detail')='toegestaan'
$detail$;
revoke all on function bito_portal_private.runtime_v1_offer_detail(text,text,text,uuid) from public,anon,authenticated,service_role;

create function bito_portal_private.runtime_v1_media(p_issuer text,p_subject text,p_email text,p_id uuid,p_revision integer,p_media uuid)
returns table(mime text,data bytea) language sql stable set search_path='' as $media$
 select b.mime,b.data from bito_portal_private.runtime_media_bytes(p_issuer,p_subject,p_id,p_revision,p_media) b
 where bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email)
 and bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p_id,p_revision,'media')='toegestaan'
$media$;
revoke all on function bito_portal_private.runtime_v1_media(text,text,text,uuid,integer,uuid) from public,anon,authenticated,service_role;

create function bito_portal_private.runtime_v1_brochure(p_issuer text,p_subject text,p_email text,p_id uuid,p_revision integer)
returns table(data bytea) language sql stable set search_path='' as $brochure$
 select b.data from bito_portal_private.runtime_brochure(p_issuer,p_subject,p_id,p_revision) b
 where bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email)
 and bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p_id,p_revision,'brochure')='toegestaan'
$brochure$;
revoke all on function bito_portal_private.runtime_v1_brochure(text,text,text,uuid,integer) from public,anon,authenticated,service_role;
