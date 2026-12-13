\set ON_ERROR_STOP on
-- Disposable rehearsal against representative existing portal/CRM source columns.
-- No data migration or production grants. All functions use fixed search paths.
do $$ begin
 if current_database()<>'portal_ci' or to_regnamespace('seller_v3_fixture') is null or to_regnamespace('seller_v3_review') is null then raise exception 'Disposable source rehearsal required';end if;
end $$;
create table seller_v3_review.applications(
 issuer text not null,subject uuid not null,verified_email text not null,requested_at timestamptz not null default now(),
 primary key(issuer,subject),check(verified_email=lower(trim(verified_email)) and length(verified_email) between 3 and 254)
);
alter table seller_v3_review.applications enable row level security;
revoke all on seller_v3_review.applications from public;
create function seller_v3_review.request_access(p_issuer text,p_subject uuid,p_email text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_issuer is distinct from 'https://abcdefghijklmnopqrst.supabase.co/auth/v1' or p_subject is null or p_email is null or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or p_email<>lower(trim(p_email)) or length(p_email)>254 then raise exception 'invalid_identity' using errcode='42501';end if;
 if exists(select 1 from seller_v3_review.accounts a where a.issuer=p_issuer and a.subject=p_subject) then raise exception 'already_reviewed';end if;
 insert into seller_v3_review.applications(issuer,subject,verified_email) values(p_issuer,p_subject,p_email)
 on conflict(issuer,subject) do update set verified_email=excluded.verified_email,requested_at=now();
 return true;
end $$;
create function seller_v3_review.approve_application(p_actor uuid,p_issuer text,p_subject uuid,p_relation uuid,p_contact uuid,p_email text) returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if not seller_v3_review.admin_ok(p_actor) then raise exception 'admin_required' using errcode='42501';end if;
 perform 1 from seller_v3_review.applications a where a.issuer=p_issuer and a.subject=p_subject and a.verified_email=p_email for update;
 if not found then raise exception 'application_conflict';end if;
 result:=seller_v3_review.approve(p_actor,p_issuer,p_subject,p_relation,p_contact,p_email,true,true);
 delete from seller_v3_review.applications a where a.issuer=p_issuer and a.subject=p_subject;
 return result;
end $$;
-- Reuse the current released publication media, not raw object storage or drafts.
create function seller_v3_review.current_photos(p_object uuid,p_relation uuid)
 returns table(media_id uuid,sort_order integer,metadata jsonb)
 language sql stable set search_path='' as $$
 select m.id,m.position,jsonb_build_object('id',m.id,'titel',m.titel,'mime',a.mime,'bytes',octet_length(a.data),'hoofdfoto',m.hoofdfoto)
 from bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 join bito_portal_private.seller_permissions sp on sp.id=v.toestemming_versie and sp.object_id=p.object_id and sp.party_id=p_relation
 join bito_portal_private.media_releases m on m.publication_id=p.id and m.revision=v.revision and m.media_type='foto'
 join bito_portal_private.prepared_media a on a.id=m.asset_id and a.object_id=p.object_id and a.active and a.digest=m.digest and a.media_type='foto'
 where p.object_id=p_object and p.status='gepubliceerd' and sp.allow_images and sp.revoked_at is null and (sp.expires_at is null or sp.expires_at>now())
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and bito_portal_private.prepared_media_source_current(a.id,p.object_id,m.digest)
 and a.mime in ('image/jpeg','image/png','image/webp') and octet_length(a.data) between 1 and 20971520
 order by m.position
$$;
revoke all on function seller_v3_review.current_photos(uuid,uuid) from public;
-- Only the explicitly structured commercial conditions; never original communication or raw notes.
create function seller_v3_review.project_conditions(p_raw jsonb,p_status text,p_outcomes jsonb) returns jsonb language plpgsql stable set search_path='' as $$
declare c jsonb; out jsonb:='[]'::jsonb; d text; clean text; idx integer:=0; detail text; outcome text; item record;
begin
 if p_raw is null then return 'null'::jsonb;end if;
 if jsonb_typeof(p_raw)<>'array' or jsonb_array_length(p_raw)>30 then raise exception 'condition_review_required';end if;
 for c in select value from jsonb_array_elements(p_raw) loop
  if jsonb_typeof(c)<>'object' or coalesce(c->>'type','') not in ('bezichtiging','bouwkundige_keuring','technisch_onderzoek','bodemonderzoek','juridisch_onderzoek','fiscaal_onderzoek','taxatie','vergunning','bestemmingswijziging','lege_oplevering','behoud_huur','interne_goedkeuring','verkoop_ander_vastgoed','overig') or coalesce(c->>'karakter','') not in ('onbekend','voorbehoud','transactiebepaling') then raise exception 'condition_review_required';end if;
  d:=nullif(trim(c->>'deadline'),''); if d is not null and (d !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or to_char(d::date,'YYYY-MM-DD')<>d) then raise exception 'condition_review_required';end if;
  clean:=nullif(trim(c->>'toelichting'),''); if length(clean)>1000 then raise exception 'condition_review_required';end if;
  outcome:=null;
  if p_status='geaccepteerd' and jsonb_typeof(p_outcomes)='object' then
   detail:=case c->>'karakter' when 'voorbehoud' then 'Voorbehoud' when 'transactiebepaling' then 'Transactiebepaling' else 'Karakter niet vastgesteld' end;
   if nullif(c->>'toelichting','') is not null then detail:=detail||' · '||(c->>'toelichting');end if;
   -- Existing CRM keys bind the exact condition index, type, original description and deadline.
   -- Ignore malformed/stale keys instead of assuming fulfilment from task completion.
   for item in select key,value from jsonb_each_text(p_outcomes) loop
    begin
     if item.key::jsonb=jsonb_build_array('extra-'||idx||'-'||(c->>'type'),detail,c->>'deadline') and item.value in ('open','vervuld','vervallen','niet_voldaan') then outcome:=item.value;end if;
    exception when invalid_text_representation then null;
    end;
   end loop;
  end if;
  out:=out||jsonb_build_array(jsonb_build_object('type',c->>'type','karakter',c->>'karakter','deadline',d,'toelichting',clean,'afhandeling',outcome)||case when c->>'juridischKarakter' in ('ontbindend','opschortend','niet_vastgesteld') and (c->>'karakter'='voorbehoud' or c->>'juridischKarakter'='niet_vastgesteld') then jsonb_build_object('juridischKarakter',c->>'juridischKarakter') else '{}'::jsonb end);idx:=idx+1;
 end loop;return out;
end $$;
create function seller_v3_review.omit_condition_texts(p_projection jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_set(p_projection,'{biedingen}',coalesce((select jsonb_agg(case when jsonb_typeof(b->'details'->'aanvullendeVoorwaarden')='array' then jsonb_set(b,'{details,aanvullendeVoorwaarden}',coalesce((select jsonb_agg(jsonb_set(c,'{toelichting}','null'::jsonb) order by ci) from jsonb_array_elements(b->'details'->'aanvullendeVoorwaarden') with ordinality as y(c,ci)),'[]'::jsonb)) else b end order by bi) from jsonb_array_elements(p_projection->'biedingen') with ordinality as x(b,bi)),'[]'::jsonb))
$$;
revoke all on function seller_v3_review.project_conditions(jsonb,text,jsonb),seller_v3_review.omit_condition_texts(jsonb) from public;
create function seller_v3_review.source_projection(p_actor uuid,p_account uuid,p_object uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a seller_v3_review.accounts%rowtype; p record; n_interest bigint; n_view bigint; bids jsonb; n_bids bigint;
begin
 if not seller_v3_review.admin_ok(p_actor) then raise exception 'admin_required' using errcode='42501';end if;
 select * into a from seller_v3_review.accounts where id=p_account and status='approved';
 if not found or not seller_v3_review.contact_ok(a.relation_id,a.contact_id,a.verified_email) or not seller_v3_review.object_ok(p_object,a.relation_id) then return null;end if;
 -- Use the currently released investor publication, not raw object details or draft text.
 select pub.id,pub.status,v.revision,v.titel,v.regio,v.vraagprijs into p from bito_portal_private.publications pub join bito_portal_private.publication_versions v on v.publication_id=pub.id and v.revision=pub.released_revision where pub.object_id=p_object and pub.status='gepubliceerd';
 if not found then return null;end if;
 if p.vraagprijs is not null and (p.vraagprijs<=0 or p.vraagprijs<>trunc(p.vraagprijs) or p.vraagprijs>10000000000) then raise exception 'unsupported_price';end if;
 select count(*) filter(where e.kind='interesse'),count(*) filter(where e.kind='bezichtiging') into n_interest,n_view from bito_portal_private.interest_events e where e.publication_id=p.id and e.revision=p.revision;
 if n_interest>100000 or n_view>100000 then raise exception 'count_limit';end if;
 -- Only portal-origin bids linked to this exact published revision, with current CRM status.
 -- Only structured commercial facts: no buyer identities, free text, internal notes or proposals.
 select count(*),coalesce(jsonb_agg(jsonb_build_object('referentie','B-'||x.seq,'bedrag',x.bedrag,'status',x.status,'details',x.details) order by x.seq),'[]'::jsonb) into n_bids,bids
 from (select row_number() over(order by br.received_at,br.id) seq,b.bedrag,case when b.status::text in ('geaccepteerd','afgewezen','ingetrokken','verlopen') then b.status::text else b.bod_karakter::text end status,
 jsonb_build_object('karakter',b.bod_karakter::text,'processtatus',b.status::text,'bieddatum',to_char(b.bieddatum,'YYYY-MM-DD'),'geldigTot',to_char(b.geldig_tot,'YYYY-MM-DD'),'geldigTotTijd',case when b.geldig_tot is not null then to_char(b.geldig_tot_tijd,'HH24:MI') else null end,'levering',to_char(b.gewenste_levering,'YYYY-MM-DD'),'financiering',case when b.financieringsvoorbehoud::text in ('geen','ja','onbekend','nader_te_bepalen') then b.financieringsvoorbehoud::text else null end,'dd',case when b.dd_voorbehoud::text in ('geen','ja','onbekend','nader_te_bepalen') then b.dd_voorbehoud::text else null end,'prijsconditie',case when lower(trim(b.kosten_type)) in ('kk','k.k.') then 'k.k.' when lower(trim(b.kosten_type)) in ('von','v.o.n.') then 'v.o.n.' else null end,'aanvullendeVoorwaarden',seller_v3_review.project_conditions(b.extra_voorwaarden,b.status::text,b.afhandeling_voorwaarden),'waarborgsom',jsonb_build_object('bedrag',case when b.waarborgsom_bedrag between 0 and 10000000000 then b.waarborgsom_bedrag else null end,'percentage',case when b.waarborgsom_pct between 0 and 100 then b.waarborgsom_pct else null end)) details
 from bito_portal_private.bid_receipts br join public.biedingen b on b.id=br.bid_id and b.object_id=p_object
 where br.publication_id=p.id and br.revision=p.revision and b.richting::text='van_koper' and b.currency='EUR' and b.bedrag between 1 and 10000000000 and b.bedrag=trunc(b.bedrag) and b.bod_karakter::text in ('indicatief','formeel') and b.status::text in ('ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd','geaccepteerd','afgewezen','ingetrokken','verlopen')) x;
 if n_bids>100 then raise exception 'bid_limit';end if;
 return jsonb_build_object('titel',p.titel,'regio',p.regio,'vraagprijs',p.vraagprijs,'status',case when exists(select 1 from jsonb_array_elements(bids) b where b->'details'->>'processtatus' in ('in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd')) then 'in_onderhandeling' else 'gepubliceerd' end,'interesse',n_interest,'bezichtigingen',n_view,'biedingen',bids,'documenten','[]'::jsonb,'fotos',coalesce((select jsonb_agg(f.metadata order by f.sort_order) from seller_v3_review.current_photos(p_object,a.relation_id) f),'[]'::jsonb));
end $$;
create function seller_v3_review.source_directory(p_actor uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare applicants jsonb;choices jsonb;
begin
 if not seller_v3_review.admin_ok(p_actor) then raise exception 'admin_required' using errcode='42501';end if;
 if (select count(*) from seller_v3_review.applications)>100 or (select count(*) from seller_v3_review.accounts where status='approved')>100 then raise exception 'pagination_required';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',a.subject,'label',a.verified_email,'relaties',coalesce((
 select jsonb_agg(jsonb_build_object('id',r.id,'label',r.bedrijfsnaam,'contacts',(
 select jsonb_agg(jsonb_build_object('id',c.id,'label',c.naam) order by c.id) from public.relatie_contactpersonen c where c.relatie_id=r.id and seller_v3_review.contact_ok(r.id,c.id,a.verified_email)
 )) order by r.id) from public.relaties r where r.soft_deleted_at is null and nullif(trim(r.bedrijfsnaam),'') is not null and exists(select 1 from public.relatie_contactpersonen c where c.relatie_id=r.id and seller_v3_review.contact_ok(r.id,c.id,a.verified_email))
 ),'[]'::jsonb)) order by a.requested_at desc,a.subject),'[]'::jsonb) into applicants from seller_v3_review.applications a;
 select coalesce(jsonb_agg(jsonb_build_object('id',q.object_id,'accountId',q.account_id,'label',q.projection->>'titel','projectie',q.projection) order by q.account_id,q.object_id),'[]'::jsonb) into choices from (
 select a.id account_id,o.id object_id,seller_v3_review.source_projection(p_actor,a.id,o.id) projection
 from seller_v3_review.accounts a join public.objecten o on a.relation_id in(o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id) where a.status='approved' and seller_v3_review.object_ok(o.id,a.relation_id)
 ) q where q.projection is not null;
 if jsonb_array_length(choices)>100 then raise exception 'pagination_required';end if;
 return jsonb_build_object('applicants',applicants,'releaseChoices',choices);
end $$;
create function seller_v3_review.release_source(p_actor uuid,p_account uuid,p_object uuid,p_expected integer,p_preview jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare current_projection jsonb;
begin
 current_projection:=seller_v3_review.source_projection(p_actor,p_account,p_object);
 if current_projection is null or (current_projection is distinct from p_preview and seller_v3_review.omit_condition_texts(current_projection) is distinct from p_preview) then raise exception 'source_preview_conflict';end if;
 return seller_v3_review.release(p_actor,p_account,p_object,p_expected,p_preview);
end $$;
revoke all on function seller_v3_review.request_access(text,uuid,text),seller_v3_review.approve_application(uuid,text,uuid,uuid,uuid,text),seller_v3_review.source_projection(uuid,uuid,uuid),seller_v3_review.source_directory(uuid),seller_v3_review.release_source(uuid,uuid,uuid,integer,jsonb) from public;

-- Filter the reviewed photo manifest against the current source, not a mutable browser identifier.
create or replace function seller_v3_review.read_dashboard(iss text,sub uuid,email text) returns jsonb language sql stable security definer set search_path='' as $$
 select case when a.id is null then null else jsonb_build_object('items',coalesce((
 select jsonb_agg((r.snapshot-'fotos')||jsonb_build_object('id',r.id,'fotos',coalesce((
  select jsonb_agg(f.metadata order by f.sort_order) from seller_v3_review.current_photos(r.object_id,a.relation_id) f
  where coalesce(r.snapshot->'fotos','[]'::jsonb) @> jsonb_build_array(f.metadata)
 ),'[]'::jsonb),'updates',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'titel',u.title,'tekst',u.body,'datum',to_char(u.shared_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) order by u.shared_at desc,u.id) from seller_v3_review.updates u where u.release_id=r.id and u.withdrawn_at is null),'[]'::jsonb)) order by r.released_at desc,r.id)
 from seller_v3_review.releases r where r.account_id=a.id and r.account_revision=a.revision and r.revoked_at is null
 and seller_v3_review.object_ok(r.object_id,a.relation_id)
 ),'[]'::jsonb)) end
 from (select 1) q left join seller_v3_review.accounts a on a.issuer=$1 and a.subject=$2 and a.verified_email=$3 and a.status='approved'
 and seller_v3_review.contact_ok(a.relation_id,a.contact_id,$3)
$$;
create function seller_v3_review.read_photo(iss text,sub uuid,email text,p_release uuid,p_media uuid)
 returns table(mime text,data bytea) language sql stable security definer set search_path='' as $$
 select a.mime,a.data from seller_v3_review.accounts s
 join seller_v3_review.releases r on r.account_id=s.id and r.id=p_release and r.account_revision=s.revision and r.revoked_at is null
 cross join lateral seller_v3_review.current_photos(r.object_id,s.relation_id) f
 join bito_portal_private.media_releases m on m.id=f.media_id
 join bito_portal_private.prepared_media a on a.id=m.asset_id and a.object_id=r.object_id and a.active and a.digest=m.digest
 where s.issuer=$1 and s.subject=$2 and s.verified_email=$3 and s.status='approved'
 and seller_v3_review.contact_ok(s.relation_id,s.contact_id,$3) and seller_v3_review.object_ok(r.object_id,s.relation_id)
 and f.media_id=p_media and coalesce(r.snapshot->'fotos','[]'::jsonb) @> jsonb_build_array(f.metadata)
$$;
revoke all on function seller_v3_review.read_dashboard(text,uuid,text),seller_v3_review.read_photo(text,uuid,text,uuid,uuid) from public;
