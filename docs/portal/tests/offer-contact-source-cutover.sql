\set ON_ERROR_STOP on
-- Reconciliation rehearsal only. Keep the historical object consent-version
-- marker until publication write and permission pinning are reconciled together.
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Existing NOLOGIN contact-control owner already has only scoped source reads.
create function bito_portal_private.contact_is_current(p_relation uuid,p_contact uuid)
returns boolean language sql stable security definer set search_path='' as $current$
 select exists(select 1 from public.relatie_contactpersonen c
 join public.relaties r on r.id=c.relatie_id and r.soft_deleted_at is null
 where c.id=p_contact and r.id=p_relation
 and not bito_portal_private.contact_is_blocked(r.id,c.id))
$current$;
grant create on schema bito_portal_private to portal_ci_contact_control_executor;
alter function bito_portal_private.contact_is_current(uuid,uuid) owner to portal_ci_contact_control_executor;
revoke create on schema bito_portal_private from portal_ci_contact_control_executor;
revoke all on function bito_portal_private.contact_is_current(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function bito_portal_private.contact_is_current(uuid,uuid) to portal_ci_offer_executor,portal_ci_terms_executor,portal_ci_receipt_executor,portal_ci_activity_executor;
create or replace function bito_portal_private.eligible_offers_internal(p_issuer text,p_subject text,p_after uuid,p_detail uuid,p_limit integer)
returns table(id uuid,revision integer,titel text,regio text,vastgoedtype text,samenvatting text,
 vraagprijs numeric,jaarhuur numeric,oppervlakte numeric,verhuursituatie text,strategie text)
language sql stable security definer set search_path='' as $$
 select p.id,v.revision,v.titel,v.regio,v.vastgoedtype,v.samenvatting,v.vraagprijs,v.jaarhuur,v.oppervlakte,v.verhuursituatie,v.strategie
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.test_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 join public.objecten o on o.id=p.object_id and o.portal_ci_beschikbaar and o.portal_ci_toestemming=v.toestemming_versie
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 50 and (p_detail is null or (p_after is null and p.id=p_detail))
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))
 order by p.id limit least(greatest(coalesce(p_limit,0),0),50)
$$;

create or replace function bito_portal_private.runtime_offers(p_issuer text,p_subject text,p_after uuid,p_detail uuid,p_limit integer)
returns table(id uuid,revision integer,titel text,regio text,vastgoedtype text,samenvatting text,
 vraagprijs numeric,jaarhuur numeric,oppervlakte numeric,verhuursituatie text,strategie text)
language sql stable security definer set search_path='' as $$
 select p.id,v.revision,v.titel,v.regio,v.vastgoedtype,v.samenvatting,v.vraagprijs,v.jaarhuur,v.oppervlakte,v.verhuursituatie,v.strategie
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.test_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 join public.objecten o on o.id=p.object_id and o.portal_ci_beschikbaar and o.portal_ci_toestemming=v.toestemming_versie
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 50 and (p_detail is null or (p_after is null and p.id=p_detail))
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))

 and (case when bito_portal_private.has_versioned_terms(p.id) then bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p.id,v.revision,'detail')='toegestaan'
 else exists(select 1 from bito_portal_private.agreement_policies ap where ap.publication_id=p.id and ap.revision=v.revision
   and (not ap.nda_required or exists(select 1 from bito_portal_private.agreement_acceptances e where e.publication_id=p.id and e.revision=v.revision and e.kind='nda' and e.account_id=a.id and e.relation_id=a.relatie_id and e.contact_id=a.contactpersoon_id))) end)
 order by p.id limit least(greatest(coalesce(p_limit,0),0),50)
$$;

create or replace function bito_portal_private.runtime_locked_offers(p_issuer text,p_subject text,p_after uuid,p_detail uuid,p_limit integer)
returns table(id uuid,revision integer)
language sql stable security definer set search_path='' as $$
 select p.id,v.revision
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.test_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 join public.objecten o on o.id=p.object_id and o.portal_ci_beschikbaar and o.portal_ci_toestemming=v.toestemming_versie
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 50 and (p_detail is null or (p_after is null and p.id=p_detail))
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))

 and (case when bito_portal_private.has_versioned_terms(p.id) then bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p.id,v.revision,'detail')='object_nda_verplicht'
 else exists(select 1 from bito_portal_private.agreement_policies ap where ap.publication_id=p.id and ap.revision=v.revision and ap.nda_required
 and not exists(select 1 from bito_portal_private.agreement_acceptances e where e.publication_id=p.id and e.revision=v.revision and e.kind='nda' and e.account_id=a.id and e.relation_id=a.relatie_id and e.contact_id=a.contactpersoon_id)) end)
 order by p.id limit least(greatest(coalesce(p_limit,0),0),50)
$$;

create or replace function bito_portal_private.runtime_v1_offer_page(p_issuer text,p_subject text,p_email text,p_after uuid,p_limit integer)
returns table(item jsonb) language sql stable security definer set search_path='' as $page$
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
 join bito_portal_private.accounts a on a.identity_issuer=s.test_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 join public.objecten o on o.id=p.object_id and o.portal_ci_beschikbaar and o.portal_ci_toestemming=v.toestemming_versie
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

create or replace function bito_portal_private.runtime_v1_locked_page(p_issuer text,p_subject text,p_email text,p_after uuid,p_limit integer)
returns table(id uuid,revision integer) language sql stable security definer set search_path='' as $locked$
 select p.id,v.revision
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.test_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 join public.objecten o on o.id=p.object_id and o.portal_ci_beschikbaar and o.portal_ci_toestemming=v.toestemming_versie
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
 join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=ac.identity_issuer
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
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=ac.identity_issuer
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
 select x.* into a from bito_portal_private.accounts x join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=x.identity_issuer join public.relatie_contactpersonen c on c.id=x.contactpersoon_id and c.relatie_id=x.relatie_id and bito_portal_private.contact_is_current(x.relatie_id,x.contactpersoon_id) where x.identity_issuer=p_issuer and x.identity_subject=p_subject and x.status='goedgekeurd';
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
-- Preserve existing function owners and ACLs. The old flag may still be read
-- by legacy internal publication and historical helpers. Remove remaining
-- grants only after the full dependency inventory and publication reconciliation.
commit;
