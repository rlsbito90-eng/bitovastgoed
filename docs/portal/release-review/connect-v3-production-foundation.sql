-- PRODUCTION FOUNDATION CANDIDATE. ROLLBACK ONLY BY DEFAULT.
-- Exact CRM production project vyjocdlwfxrblusfngfq; never run against external or staging.
-- Derived from closed staging source 84f8e6693e7e108b379f96f7a4883939ab24503e.
-- Existing production settings remain closed and unconfigured. No modification to them.
-- One atomic statement, no login/runtime roles, no CRM rights, no existing CRM writes.
-- Requires externally verified project identity and transaction-local bito.v3_target_project pin.
-- Do not change MODE for permanent installation until the independent production review passes.
do $bito_closed$
declare item record; fn_count int; table_count int; mode text := 'rollback'; -- MODE
begin
 if mode not in ('install','rollback') or current_user<>'postgres' or session_user<>'postgres' or current_database()<>'postgres' or current_setting('bito.v3_target_project',true) is distinct from 'vyjocdlwfxrblusfngfq' or to_regnamespace('seller_v3_review') is not null or to_regnamespace('seller_v3_fixture') is not null or exists(select 1 from pg_roles where rolname='bito_connect_v3_closed_owner' or rolname like 'seller_v3_ci_%') or not (select count(*)=1 and bool_and(enabled=false and external_issuer is null) from bito_portal_private.settings) then raise exception 'Closed production prerequisite failed';end if;
 if exists(select 1 from public.notification_events where event_type in ('connect_seller_reply_due','connect_seller_intake_due')) then raise exception 'Unexpected pilot notifications';end if;
 begin
 -- pinned seller-access-rehearsal.sql
-- CI only, not a production migration. Rollback at caller.

create schema seller_v3_review;
revoke all on schema seller_v3_review from public;
-- Sealed foundation: activation requires a different, reviewed DDL package.
create table seller_v3_review.pilot_control(
 singleton boolean primary key default true check(singleton),
 staging_ref text not null check(staging_ref='vyjocdlwfxrblusfngfq'),
 external_issuer text not null check(external_issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1'),
 source_commit text not null check(source_commit='84f8e6693e7e108b379f96f7a4883939ab24503e'),
 runtime_enabled boolean not null default false constraint seller_v3_sealed_runtime check(not runtime_enabled)
);
alter table seller_v3_review.pilot_control enable row level security;
insert into seller_v3_review.pilot_control(staging_ref,external_issuer,source_commit) values('vyjocdlwfxrblusfngfq','https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1','84f8e6693e7e108b379f96f7a4883939ab24503e');
create function seller_v3_review.pilot_open() returns boolean language sql stable set search_path='' as $$
 select coalesce((select runtime_enabled from seller_v3_review.pilot_control where singleton),false)
$$;
revoke all on function seller_v3_review.pilot_open() from public;
create table seller_v3_review.accounts(
 id uuid primary key default gen_random_uuid(), issuer text not null, subject uuid not null,
 relation_id uuid not null references public.relaties(id), contact_id uuid not null references public.relatie_contactpersonen(id),
 verified_email text not null check(verified_email=lower(trim(verified_email)) and length(verified_email) between 3 and 254),
 status text not null check(status in ('approved','suspended','revoked')),
 revision integer not null default 1 check(revision>0), approved_by uuid not null, approved_at timestamptz not null default now(),
 unique(issuer,subject)
);
create table seller_v3_review.releases(
 id uuid primary key default gen_random_uuid(),account_id uuid not null references seller_v3_review.accounts(id),
 object_id uuid not null references public.objecten(id),account_revision integer not null,
 snapshot jsonb not null check(jsonb_typeof(snapshot)='object' and octet_length(snapshot::text)<=65536),
 released_by uuid not null,released_at timestamptz not null default now(),revoked_at timestamptz,revoked_by uuid,
 check((revoked_at is null)=(revoked_by is null))
);
create unique index seller_v3_active_release on seller_v3_review.releases(account_id,object_id) where revoked_at is null;
create table seller_v3_review.updates(
 id uuid primary key default gen_random_uuid(),release_id uuid not null references seller_v3_review.releases(id),
 title text not null check(length(trim(title)) between 1 and 100),body text not null check(length(trim(body)) between 1 and 1000),
 shared_by uuid not null,shared_at timestamptz not null default clock_timestamp(),withdrawn_at timestamptz,withdrawn_by uuid,
 check((withdrawn_at is null)=(withdrawn_by is null))
);
alter table seller_v3_review.updates enable row level security;
create table seller_v3_review.audit(
 id bigint generated always as identity primary key, actor uuid not null, account_id uuid not null, release_id uuid,
 action text not null check(action in ('approve','suspend','revoke_account','release','withdraw','share_update','withdraw_update')), at timestamptz not null default now()
);
alter table seller_v3_review.accounts enable row level security;
alter table seller_v3_review.releases enable row level security;
alter table seller_v3_review.audit enable row level security;
revoke all on all tables in schema seller_v3_review from public;
-- Existing CRM authority is independent of investor-account approval and mandate tokens.
create function seller_v3_review.admin_ok(actor uuid) returns boolean language sql stable set search_path='' as $$
 select seller_v3_review.pilot_open() and exists(select 1 from public.user_roles where user_id=$1 and role='admin')
$$;
create function seller_v3_review.contact_ok(rel uuid,contact uuid,email text) returns boolean language sql stable set search_path='' as $$
 select seller_v3_review.pilot_open() and exists(select 1 from public.relaties r join public.relatie_contactpersonen c on c.relatie_id=r.id
 where r.id=$1 and r.soft_deleted_at is null and c.id=$2 and lower(trim(c.email))=$3 and nullif(trim(c.naam),'') is not null)
$$;
create function seller_v3_review.object_ok(obj uuid,rel uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.objecten o where o.id=$1 and o.soft_deleted_at is null and not o.is_archived and o.intern_vertrouwelijk is distinct from true
 and $2 in(o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id))
$$;
create function seller_v3_review.approve(actor uuid,iss text,sub uuid,rel uuid,contact uuid,email text,identity_verified boolean,authority_reviewed boolean) returns uuid
 language plpgsql security definer set search_path='' as $$
 declare result uuid;
 begin
 if not seller_v3_review.admin_ok(actor) or identity_verified is distinct from true or authority_reviewed is distinct from true
 or iss is distinct from 'https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1' or not seller_v3_review.contact_ok(rel,contact,email) then
 raise exception 'seller_approval_denied' using errcode='42501';end if;
 insert into seller_v3_review.accounts(issuer,subject,relation_id,contact_id,verified_email,status,approved_by) values(iss,sub,rel,contact,email,'approved',actor) returning id into result;
 insert into seller_v3_review.audit(actor,account_id,action) values(actor,result,'approve');
 return result;
 end $$;
create function seller_v3_review.release(actor uuid,account uuid,obj uuid,expected integer,projection jsonb) returns uuid
 language plpgsql security definer set search_path='' as $$
 declare a seller_v3_review.accounts%rowtype; result uuid;
 begin
 if not seller_v3_review.admin_ok(actor) then raise exception 'admin_required' using errcode='42501';end if;
 select * into a from seller_v3_review.accounts where id=account for update;
 if not found or a.status<>'approved' or a.revision<>expected or not seller_v3_review.contact_ok(a.relation_id,a.contact_id,a.verified_email) or not seller_v3_review.object_ok(obj,a.relation_id) then raise exception 'seller_scope_denied' using errcode='42501';end if;
 -- Top-level and nested allowlist. Browser/server DTO performs full typed validation.
 if jsonb_typeof(projection) is distinct from 'object' or not(projection ?& array['titel','regio','vraagprijs','status','interesse','bezichtigingen','biedingen','documenten'])
 or (select count(*) from jsonb_object_keys(projection))<>(8+(case when projection?'fotos' then 1 else 0 end))
 or jsonb_typeof(projection->'biedingen') is distinct from 'array' or jsonb_typeof(projection->'documenten') is distinct from 'array'
 or jsonb_array_length(projection->'biedingen')>100 or jsonb_array_length(projection->'documenten')>50
 or exists(select 1 from jsonb_array_elements(projection->'biedingen') b where jsonb_typeof(b) is distinct from 'object' or not(b ?& array['referentie','bedrag','status']) or (select count(*) from jsonb_object_keys(b))<>(3+(case when b?'details' then 1 else 0 end)) or (b?'details' and (jsonb_typeof(b->'details') is distinct from 'object' or not((b->'details') ?& array['karakter','processtatus','bieddatum','geldigTot','geldigTotTijd','levering','financiering','dd','prijsconditie']) or (select count(*) from jsonb_object_keys(b->'details'))<>(9+(case when (b->'details')?'aanvullendeVoorwaarden' then 1 else 0 end)+(case when (b->'details')?'waarborgsom' then 1 else 0 end)) or ((b->'details')?'aanvullendeVoorwaarden' and jsonb_typeof(b->'details'->'aanvullendeVoorwaarden') not in ('array','null')) or ((b->'details')?'waarborgsom' and (jsonb_typeof(b->'details'->'waarborgsom') is distinct from 'object' or not((b->'details'->'waarborgsom') ?& array['bedrag','percentage']) or (select count(*) from jsonb_object_keys(b->'details'->'waarborgsom'))<>2)))))
 or exists(select 1 from jsonb_array_elements(projection->'documenten') d where jsonb_typeof(d) is distinct from 'object' or not(d ?& array['titel','status']) or (select count(*) from jsonb_object_keys(d))<>2)
 or (projection?'fotos' and (jsonb_typeof(projection->'fotos') is distinct from 'array' or jsonb_array_length(projection->'fotos')>40))
 or exists(select 1 from jsonb_array_elements(coalesce(projection->'fotos','[]'::jsonb)) f where jsonb_typeof(f) is distinct from 'object' or not(f ?& array['id','titel','mime','bytes','hoofdfoto']) or (select count(*) from jsonb_object_keys(f))<>5)
 then raise exception 'invalid_projection';end if;
 insert into seller_v3_review.releases(account_id,object_id,account_revision,snapshot,released_by) values(account,obj,expected,projection,actor) returning id into result;
 insert into seller_v3_review.audit(actor,account_id,release_id,action) values(actor,account,result,'release');return result;
 end $$;
create function seller_v3_review.withdraw(actor uuid,account uuid,release_id uuid) returns boolean language plpgsql security definer set search_path='' as $$
 begin
 if not seller_v3_review.admin_ok(actor) then raise exception 'admin_required' using errcode='42501';end if;
 update seller_v3_review.releases r set revoked_at=now(),revoked_by=actor where r.id=release_id and r.account_id=account and r.revoked_at is null;
 if not found then raise exception 'release_conflict';end if;
 insert into seller_v3_review.audit(actor,account_id,release_id,action) values(actor,account,release_id,'withdraw');return true;
 end $$;
create function seller_v3_review.close_account(actor uuid,account uuid,expected integer,next_status text) returns boolean language plpgsql security definer set search_path='' as $$
 begin
 if not seller_v3_review.admin_ok(actor) or next_status not in ('suspended','revoked') or next_status is null then raise exception 'admin_required' using errcode='42501';end if;
 update seller_v3_review.accounts set status=next_status,revision=revision+1 where id=account and revision=expected and status='approved';
 if not found then raise exception 'account_conflict';end if;
 insert into seller_v3_review.audit(actor,account_id,action) values(actor,account,case when next_status='suspended' then 'suspend' else 'revoke_account' end);return true;
 end $$;
create function seller_v3_review.share_update(p_actor uuid,p_account uuid,p_release uuid,p_title text,p_body text) returns uuid
 language plpgsql security definer set search_path='' as $$
 declare a seller_v3_review.accounts%rowtype; r seller_v3_review.releases%rowtype; result uuid;
 begin
 if not seller_v3_review.admin_ok(p_actor) then raise exception 'admin_required' using errcode='42501';end if;
 select * into a from seller_v3_review.accounts where id=p_account for update;
 select * into r from seller_v3_review.releases where id=p_release and account_id=p_account and revoked_at is null for update;
 if not found or a.id is null or a.status<>'approved' or r.account_revision<>a.revision or not seller_v3_review.contact_ok(a.relation_id,a.contact_id,a.verified_email) or not seller_v3_review.object_ok(r.object_id,a.relation_id) then raise exception 'seller_scope_denied' using errcode='42501';end if;
 if p_title is null or p_body is null or length(trim(p_title)) not between 1 and 100 or length(trim(p_body)) not between 1 and 1000 then raise exception 'invalid_update';end if;
 if (select count(*) from seller_v3_review.updates where release_id=p_release)>=100 or (select count(*) from seller_v3_review.updates where release_id=p_release and withdrawn_at is null)>=50 then raise exception 'update_limit';end if;
 insert into seller_v3_review.updates(release_id,title,body,shared_by) values(p_release,trim(p_title),trim(p_body),p_actor) returning id into result;
 insert into seller_v3_review.audit(actor,account_id,release_id,action) values(p_actor,p_account,p_release,'share_update');
 return result;
 end $$;
create function seller_v3_review.withdraw_update(p_actor uuid,p_account uuid,p_release uuid,p_update uuid) returns boolean language plpgsql security definer set search_path='' as $$
 begin
 if not seller_v3_review.admin_ok(p_actor) then raise exception 'admin_required' using errcode='42501';end if;
 update seller_v3_review.updates u set withdrawn_at=clock_timestamp(),withdrawn_by=p_actor where u.id=p_update and u.release_id=p_release and u.withdrawn_at is null and exists(select 1 from seller_v3_review.releases r where r.id=p_release and r.account_id=p_account);
 if not found then raise exception 'update_conflict';end if;
 insert into seller_v3_review.audit(actor,account_id,release_id,action) values(p_actor,p_account,p_release,'withdraw_update');return true;
 end $$;
-- Read uses verified issuer/subject/email supplied by trusted server only.
-- Identity, relationship and current release are checked atomically in one SQL statement.
create function seller_v3_review.read_dashboard(iss text,sub uuid,email text) returns jsonb language sql stable security definer set search_path='' as $$
 select case when a.id is null then null else jsonb_build_object('items',coalesce((
 select jsonb_agg(r.snapshot||jsonb_build_object('id',r.id,'updates',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'titel',u.title,'tekst',u.body,'datum',to_char(u.shared_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) order by u.shared_at desc,u.id) from seller_v3_review.updates u where u.release_id=r.id and u.withdrawn_at is null),'[]'::jsonb)) order by r.released_at desc,r.id)
 from seller_v3_review.releases r where r.account_id=a.id and r.account_revision=a.revision and r.revoked_at is null
 and seller_v3_review.object_ok(r.object_id,a.relation_id)
 ),'[]'::jsonb)) end
 from (select 1) q left join seller_v3_review.accounts a on a.issuer=$1 and a.subject=$2 and a.verified_email=$3 and a.status='approved'
 and seller_v3_review.contact_ok(a.relation_id,a.contact_id,$3)
$$;
create function seller_v3_review.admin_state(actor uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not seller_v3_review.admin_ok(actor) then raise exception 'admin_required' using errcode='42501';end if;
 if (select count(*) from seller_v3_review.accounts)>100 or exists(select 1 from seller_v3_review.releases group by account_id having count(*)>100) then raise exception 'pagination_required';end if;
 return jsonb_build_object('accounts',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'relatieId',a.relation_id,'contactId',a.contact_id,'email',a.verified_email,'status',a.status,'revision',a.revision,'releases',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'objectId',r.object_id,'actief',r.revoked_at is null and a.status='approved' and r.account_revision=a.revision and seller_v3_review.object_ok(r.object_id,a.relation_id) and seller_v3_review.contact_ok(a.relation_id,a.contact_id,a.verified_email),'titel',r.snapshot->>'titel','updates',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'titel',u.title,'tekst',u.body,'datum',to_char(u.shared_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'actief',u.withdrawn_at is null) order by u.shared_at desc,u.id) from seller_v3_review.updates u where u.release_id=r.id),'[]'::jsonb)) order by r.released_at desc,r.id) from seller_v3_review.releases r where r.account_id=a.id),'[]'::jsonb)) order by a.approved_at desc,a.id) from seller_v3_review.accounts a),'[]'::jsonb));
end $$;
revoke all on all functions in schema seller_v3_review from public;
-- No role grants here. Fixture separately tests restricted execute-only roles.

-- pinned seller-sources-rehearsal.sql
-- Disposable rehearsal against representative existing portal/CRM source columns.
-- No data migration or production grants. All functions use fixed search paths.

create table seller_v3_review.applications(
 issuer text not null,subject uuid not null,verified_email text not null,requested_at timestamptz not null default now(),
 primary key(issuer,subject),check(verified_email=lower(trim(verified_email)) and length(verified_email) between 3 and 254)
);
alter table seller_v3_review.applications enable row level security;
revoke all on seller_v3_review.applications from public;
create function seller_v3_review.request_access(p_issuer text,p_subject uuid,p_email text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not seller_v3_review.pilot_open() or p_issuer is distinct from 'https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1' or p_subject is null or p_email is null or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or p_email<>lower(trim(p_email)) or length(p_email)>254 then raise exception 'invalid_identity' using errcode='42501';end if;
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

-- pinned seller-conversation-rehearsal.sql
-- Disposable only. Conversation tied to the exact active CRM-linked dossier release.

create table seller_v3_review.messages(
 id uuid primary key default gen_random_uuid(),release_id uuid not null references seller_v3_review.releases(id),
 direction text not null check(direction in ('verkoper','bito')),actor uuid not null,request_id uuid not null,
 body text not null check(length(trim(body)) between 1 and 2000),sent_at timestamptz not null default clock_timestamp(),
 unique(release_id,direction,request_id)
);
alter table seller_v3_review.messages enable row level security;
revoke all on seller_v3_review.messages from public;
create function seller_v3_review.conversation_scope(p_account uuid,p_release uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from seller_v3_review.accounts a join seller_v3_review.releases r on r.account_id=a.id and r.id=p_release
 where a.id=p_account and a.status='approved' and r.account_revision=a.revision and r.revoked_at is null
 and seller_v3_review.contact_ok(a.relation_id,a.contact_id,a.verified_email) and seller_v3_review.object_ok(r.object_id,a.relation_id))
$$;
create function seller_v3_review.seller_account(p_issuer text,p_subject uuid,p_email text) returns uuid language sql stable set search_path='' as $$
 select id from seller_v3_review.accounts where issuer=p_issuer and subject=p_subject and verified_email=p_email and status='approved'
$$;
create function seller_v3_review.conversation_rows(p_release uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object('id',id,'richting',direction,'tekst',body,'datum',to_char(sent_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) order by sent_at,id),'[]'::jsonb)) from seller_v3_review.messages where release_id=p_release
$$;
create function seller_v3_review.write_message(p_actor uuid,p_account uuid,p_release uuid,p_request uuid,p_body text,p_direction text) returns uuid language plpgsql set search_path='' as $$
 declare found_message seller_v3_review.messages%rowtype; result uuid;
 begin
 perform 1 from seller_v3_review.accounts where id=p_account for update;
 perform 1 from seller_v3_review.releases where id=p_release and account_id=p_account for update;
 if not seller_v3_review.conversation_scope(p_account,p_release) or p_actor is null or p_request is null or p_body is null or length(trim(p_body)) not between 1 and 2000 or p_direction not in ('verkoper','bito') then raise exception 'conversation_denied' using errcode='42501';end if;
 select * into found_message from seller_v3_review.messages where release_id=p_release and direction=p_direction and request_id=p_request;
 if found then
 if found_message.actor<>p_actor or found_message.body<>trim(p_body) then raise exception 'message_conflict' using errcode='23505';end if;
 return found_message.id;end if;
 if (select count(*) from seller_v3_review.messages where release_id=p_release)>=100 then raise exception 'conversation_limit';end if;
 insert into seller_v3_review.messages(release_id,direction,actor,request_id,body) values(p_release,p_direction,p_actor,p_request,trim(p_body)) returning id into result;
 return result;
 end $$;
create function seller_v3_review.seller_conversation(p_issuer text,p_subject uuid,p_email text,p_release uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
 declare a uuid:=seller_v3_review.seller_account(p_issuer,p_subject,p_email);begin
 if not seller_v3_review.conversation_scope(a,p_release) then raise exception 'conversation_denied' using errcode='42501';end if;
 return seller_v3_review.conversation_rows(p_release);end $$;
create function seller_v3_review.seller_message(p_issuer text,p_subject uuid,p_email text,p_release uuid,p_request uuid,p_body text) returns uuid language plpgsql security definer set search_path='' as $$
 declare a uuid;begin
 select id into a from seller_v3_review.accounts where issuer=p_issuer and subject=p_subject and verified_email=p_email and status='approved' for update;
 return seller_v3_review.write_message(p_subject,a,p_release,p_request,p_body,'verkoper');end $$;
create function seller_v3_review.admin_conversation(p_actor uuid,p_account uuid,p_release uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
 begin if not seller_v3_review.admin_ok(p_actor) or not seller_v3_review.conversation_scope(p_account,p_release) then raise exception 'conversation_denied' using errcode='42501';end if;return seller_v3_review.conversation_rows(p_release);end $$;
create function seller_v3_review.admin_reply(p_actor uuid,p_account uuid,p_release uuid,p_request uuid,p_body text) returns uuid language plpgsql security definer set search_path='' as $$
 begin if not seller_v3_review.admin_ok(p_actor) then raise exception 'conversation_denied' using errcode='42501';end if;return seller_v3_review.write_message(p_actor,p_account,p_release,p_request,p_body,'bito');end $$;
revoke all on function seller_v3_review.conversation_scope(uuid,uuid),seller_v3_review.seller_account(text,uuid,text),seller_v3_review.conversation_rows(uuid),seller_v3_review.write_message(uuid,uuid,uuid,uuid,text,text),seller_v3_review.seller_conversation(text,uuid,text,uuid),seller_v3_review.seller_message(text,uuid,text,uuid,uuid,text),seller_v3_review.admin_conversation(uuid,uuid,uuid),seller_v3_review.admin_reply(uuid,uuid,uuid,uuid,text) from public;

-- Active conversations only. A reply is due precisely when the latest message came from the seller.
-- Limit is applied after filtering and ordering. The extra row indicates a truncated result.
create index seller_v3_messages_latest on seller_v3_review.messages(release_id,sent_at desc,id desc);
create function seller_v3_review.admin_inbox(p_actor uuid,p_only_reply boolean) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not seller_v3_review.admin_ok(p_actor) or p_only_reply is null then raise exception 'conversation_denied' using errcode='42501';end if;
 with recent as (
  select a.id account_id,r.id release_id,r.object_id,r.snapshot->>'titel' titel,a.verified_email,
   m.id message_id,m.direction,m.body,m.sent_at
  from seller_v3_review.releases r
  join seller_v3_review.accounts a on a.id=r.account_id
  join lateral(select id,direction,body,sent_at from seller_v3_review.messages where release_id=r.id order by sent_at desc,id desc limit 1)m on true
  where seller_v3_review.conversation_scope(a.id,r.id) and (not p_only_reply or m.direction='verkoper')
  order by m.sent_at desc,m.id desc,r.id
  limit 101
 ), numbered as (
  select *,row_number() over(order by sent_at desc,message_id desc,release_id) as n from recent
 )
 select jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object('accountId',account_id,'releaseId',release_id,'objectId',object_id,'titel',titel,'email',verified_email,'laatsteBericht',jsonb_build_object('id',message_id,'richting',direction,'samenvatting',left(body,180),'datum',to_char(sent_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),'reactieNodig',direction='verkoper') order by n) filter(where n<=100),'[]'::jsonb),'meer',count(*)>100) into result from numbered;
 return result;
end $$;
revoke all on function seller_v3_review.admin_inbox(uuid,boolean) from public;

-- pinned seller-notifications-rehearsal.sql
-- Review only: automatic primary-admin notification routing, optional dossier override.

create table seller_v3_review.notification_recipients(
 release_id uuid primary key references seller_v3_review.releases(id),
 user_id uuid not null
);
alter table seller_v3_review.notification_recipients enable row level security;
revoke all on seller_v3_review.notification_recipients from public;
-- Pin the sole authorized administrator as default. With several admins and no
-- established default, never guess or distribute confidential events.
create table seller_v3_review.notification_primary(singleton boolean primary key default true check(singleton),user_id uuid not null);
alter table seller_v3_review.notification_primary enable row level security;
revoke all on seller_v3_review.notification_primary from public;
create function seller_v3_review.sole_admin() returns uuid language sql stable set search_path='' as $$
 select case when count(*)=1 then min(user_id::text)::uuid else null end
 from (select distinct user_id from public.user_roles where role='admin' and user_id is not null) a
$$;
-- Primary administrator intentionally not configured in sealed install.
create function seller_v3_review.default_notification_admin() returns uuid language sql stable set search_path='' as $$
 select coalesce((select user_id from seller_v3_review.notification_primary where seller_v3_review.admin_ok(user_id)),seller_v3_review.sole_admin())
$$;
create function seller_v3_review.effective_notification_admin(p_release uuid) returns uuid language sql stable set search_path='' as $$
 select coalesce((select user_id from seller_v3_review.notification_recipients where release_id=p_release and seller_v3_review.admin_ok(user_id)),seller_v3_review.default_notification_admin())
$$;
create function seller_v3_review.multiple_notification_admins() returns boolean language sql stable set search_path='' as $$
 select count(distinct user_id)>1 from public.user_roles where role='admin'
$$;
revoke all on function seller_v3_review.sole_admin(),seller_v3_review.default_notification_admin(),seller_v3_review.effective_notification_admin(uuid),seller_v3_review.multiple_notification_admins() from public;
create function seller_v3_review.reconcile_message_notifications() returns void language plpgsql security definer set search_path='' as $$
begin
 -- Serialize reconciliation; no user-supplied recipient or message preview.
 perform pg_advisory_xact_lock(741852963);
 insert into seller_v3_review.notification_primary(user_id) select a.id from (select seller_v3_review.sole_admin() id)a where a.id is not null on conflict(singleton) do nothing;
 update public.notification_events e set resolved_at=clock_timestamp(),updated_at=clock_timestamp()
 where e.event_type='connect_seller_reply_due' and e.source_type='connect_seller_release' and e.resolved_at is null
 and not exists(
 select 1 from seller_v3_review.releases r cross join lateral(select seller_v3_review.effective_notification_admin(r.id) user_id)n
 join lateral(select id,direction from seller_v3_review.messages where release_id=r.id order by sent_at desc,id desc limit 1)m on true
 where n.user_id=e.user_id and r.id::text=e.source_id and m.direction='verkoper'
 and e.occurrence_key='connect_seller_reply_due:'||r.id||':'||m.id
 and seller_v3_review.admin_ok(n.user_id) and seller_v3_review.conversation_scope(r.account_id,r.id)
 and coalesce((select p.in_app_enabled from public.notification_preferences p where p.user_id=n.user_id),false));
 insert into public.notification_events(user_id,event_type,source_type,source_id,occurrence_key,title,body,priority,href,metadata)
 select n.user_id,'connect_seller_reply_due','connect_seller_release',r.id::text,
 'connect_seller_reply_due:'||r.id||':'||m.id,'Bito Connect · reactie nodig','Er staat een verkopersgesprek open. Open de beveiligde inbox.','normaal',
 '/connect/instellingen?berichten=1&gesprek='||r.id,jsonb_build_object('in_app_only',true)
 from seller_v3_review.releases r cross join lateral(select seller_v3_review.effective_notification_admin(r.id) user_id)n
 join lateral(select id,direction from seller_v3_review.messages where release_id=r.id order by sent_at desc,id desc limit 1)m on true
 where m.direction='verkoper' and seller_v3_review.admin_ok(n.user_id) and seller_v3_review.conversation_scope(r.account_id,r.id)
 and coalesce((select p.in_app_enabled from public.notification_preferences p where p.user_id=n.user_id),false)
 on conflict(user_id,occurrence_key) do update set resolved_at=null,updated_at=clock_timestamp() where public.notification_events.resolved_at is not null;
end $$;
create function seller_v3_review.message_notification_trigger() returns trigger language plpgsql security definer set search_path='' as $$
begin perform seller_v3_review.reconcile_message_notifications();return null;end $$;
create trigger seller_review_message_notification after insert on seller_v3_review.messages for each statement execute function seller_v3_review.message_notification_trigger();
create trigger seller_review_notification_release after update on seller_v3_review.releases for each statement execute function seller_v3_review.message_notification_trigger();
create trigger seller_review_notification_account after update on seller_v3_review.accounts for each statement execute function seller_v3_review.message_notification_trigger();
create trigger seller_review_notification_recipient after insert or update or delete on seller_v3_review.notification_recipients for each statement execute function seller_v3_review.message_notification_trigger();
revoke all on function seller_v3_review.reconcile_message_notifications(),seller_v3_review.message_notification_trigger() from public;
-- No executor grants for reconciliation, no push deliveries, no new CRM tasks. Existing source/role/preference
-- changes outside these triggers need a controlled periodic reconciliation before real release.

-- Only claim notifications for your own current authorized CRM identity.
-- No arbitrary recipients, no takeover of another current admin.
create function seller_v3_review.assign_notification(p_actor uuid,p_account uuid,p_release uuid,p_claim boolean) returns boolean language plpgsql security definer set search_path='' as $$
declare assigned uuid;
begin
 if not seller_v3_review.admin_ok(p_actor) or p_claim is null then raise exception 'conversation_denied' using errcode='42501';end if;
 perform 1 from seller_v3_review.accounts where id=p_account for update;
 perform 1 from seller_v3_review.releases where id=p_release and account_id=p_account for update;
 if not seller_v3_review.conversation_scope(p_account,p_release) then raise exception 'conversation_denied' using errcode='42501';end if;
 select user_id into assigned from seller_v3_review.notification_recipients where release_id=p_release for update;
 if p_claim then
  -- A sole administrator is already the default; no manual override needed.
  if not seller_v3_review.multiple_notification_admins() then return true;end if;
  if assigned is not null and assigned<>p_actor and seller_v3_review.admin_ok(assigned) then raise exception 'assignment_conflict' using errcode='23505';end if;
  insert into seller_v3_review.notification_recipients(release_id,user_id) values(p_release,p_actor) on conflict(release_id) do update set user_id=excluded.user_id;
 else
  if assigned is not null and assigned<>p_actor then raise exception 'assignment_conflict' using errcode='23505';end if;
  delete from seller_v3_review.notification_recipients where release_id=p_release and user_id=p_actor;
 end if;
 return true;
end $$;
revoke all on function seller_v3_review.assign_notification(uuid,uuid,uuid,boolean) from public;
-- Preserve the existing authorized inbox and enrich only its returned rows.
alter function seller_v3_review.admin_inbox(uuid,boolean) rename to admin_inbox_base;
create function seller_v3_review.admin_inbox(p_actor uuid,p_only_reply boolean) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p jsonb;
begin
 p:=seller_v3_review.admin_inbox_base(p_actor,p_only_reply);
 return jsonb_set(p,'{items}',coalesce((select jsonb_agg(x.row||jsonb_build_object(
 'meldingToewijzing',case when effective.user_id=p_actor then 'aan_mij' when effective.user_id is not null then 'andere_beheerder' else 'niet_toegewezen' end,
 'meldingRoute',case when n.user_id is not null and seller_v3_review.admin_ok(n.user_id) then 'handmatig' when effective.user_id is not null then 'automatisch' else 'niet_ingesteld' end,
 'meldingTeam',seller_v3_review.multiple_notification_admins()) order by x.seq)
 from jsonb_array_elements(p->'items') with ordinality as x(row,seq)
 left join seller_v3_review.notification_recipients n on n.release_id=(x.row->>'releaseId')::uuid
 cross join lateral(select seller_v3_review.effective_notification_admin((x.row->>'releaseId')::uuid) user_id)effective),'[]'::jsonb));
end $$;
revoke all on function seller_v3_review.admin_inbox(uuid,boolean) from public;

-- pinned seller-intake-rehearsal.sql
-- Disposable review: verified seller can submit without dossier approval.
-- No seller may infer duplicate/relationship data or create CRM objects directly.

create table seller_v3_review.intakes(
 id uuid primary key default gen_random_uuid(),issuer text not null,subject uuid not null,email text not null,request_id uuid not null,
 gegevens jsonb not null,status text not null default 'ontvangen' check(status in ('ontvangen','verwerkt','afgewezen')),
 received_at timestamptz not null default clock_timestamp(),reviewed_at timestamptz,reviewed_by uuid,
 relation_created boolean not null default false,
 object_id uuid references public.objecten(id),relation_id uuid references public.relaties(id),contact_id uuid references public.relatie_contactpersonen(id),
 unique(issuer,subject,request_id)
);
alter table seller_v3_review.intakes enable row level security;
revoke all on seller_v3_review.intakes from public;
create function seller_v3_review.intake_identity(p_issuer text,p_subject uuid,p_email text) returns boolean language sql stable set search_path='' as $$
 select seller_v3_review.pilot_open() and p_issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1' and p_subject is not null and p_email=lower(trim(p_email)) and length(p_email) between 3 and 254
 and not exists(select 1 from seller_v3_review.accounts a where a.issuer=p_issuer and a.subject=p_subject and (a.status<>'approved' or a.verified_email<>p_email or not seller_v3_review.contact_ok(a.relation_id,a.contact_id,p_email)))
$$;
create function seller_v3_review.intake_address(p_text text) returns text language sql immutable set search_path='' as $$
 select regexp_replace(lower(coalesce(p_text,'')),'[^[:alnum:]]','','g')
$$;
create function seller_v3_review.intake_matches(p_data jsonb) returns table(id uuid,titel text,archief boolean) language sql stable set search_path='' as $$
 select o.id,left(o.objectnaam,160),o.is_archived or o.soft_deleted_at is not null from public.objecten o
 where seller_v3_review.intake_address(o.postcode)=seller_v3_review.intake_address(p_data->>'postcode')
 and seller_v3_review.intake_address(o.adres)=seller_v3_review.intake_address(p_data->>'adres')
 order by o.id
$$;
create function seller_v3_review.intake_contacts(p_email text) returns table(relatie_id uuid,contact_id uuid,relatie text,contact text) language sql stable set search_path='' as $$
 select r.id,c.id,left(r.bedrijfsnaam,200),left(c.naam,200) from public.relaties r join public.relatie_contactpersonen c on c.relatie_id=r.id
 where seller_v3_review.contact_ok(r.id,c.id,p_email) order by r.id,c.id
$$;
create function seller_v3_review.submit_intake(p_issuer text,p_subject uuid,p_email text,p_request uuid,p_data jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare old seller_v3_review.intakes%rowtype; result uuid; k text; lim numeric;
begin
 if seller_v3_review.intake_identity(p_issuer,p_subject,p_email) is distinct from true or p_request is null then raise exception 'intake_denied' using errcode='42501';end if;
 if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>10000 or not(p_data ?& array['titel','adres','postcode','plaats','type','vraagprijs','jaarhuur','oppervlakte','verhuur','rol','portefeuille','transformatie','toelichting']) or (select count(*) from jsonb_object_keys(p_data))<>(13+(case when p_data?'contactgegevens' then 1 else 0 end)) then raise exception 'invalid_intake';end if;
 foreach k in array array['titel','adres','postcode','plaats','type','verhuur','rol','toelichting'] loop if jsonb_typeof(p_data->k) is distinct from 'string' or trim(p_data->>k)<>p_data->>k then raise exception 'invalid_intake';end if;end loop;
 if length(p_data->>'titel') not between 1 and 160 or length(p_data->>'adres') not between 3 and 160 or seller_v3_review.intake_address(p_data->>'adres')='' or p_data->>'postcode' !~ '^[1-9][0-9]{3}[A-Z]{2}$' or length(p_data->>'plaats') not between 1 and 100 or length(p_data->>'toelichting')>2000
 or p_data->>'type' not in ('wonen','winkels','bedrijfshallen','logistiek','industrieel','kantoren','hotels','zorgvastgoed','mixed_use','ontwikkellocatie') or p_data->>'verhuur' not in ('verhuurd','leeg','gedeeltelijk','onbekend') or p_data->>'rol' not in ('eigenaar','vertegenwoordiger','aanbieder') or jsonb_typeof(p_data->'portefeuille')<>'boolean' or jsonb_typeof(p_data->'transformatie')<>'boolean' then raise exception 'invalid_intake';end if;
 if p_data?'contactgegevens' then
  if jsonb_typeof(p_data->'contactgegevens') is distinct from 'object' or not ((p_data->'contactgegevens') ?& array['naam','bedrijf','telefoon']) or (select count(*) from jsonb_object_keys(p_data->'contactgegevens'))<>3 then raise exception 'invalid_intake';end if;
  if jsonb_typeof(p_data->'contactgegevens'->'naam') is distinct from 'string' or length(trim(p_data->'contactgegevens'->>'naam')) not between 1 and 160 then raise exception 'invalid_intake';end if;
  foreach k in array array['bedrijf','telefoon'] loop
   if jsonb_typeof(p_data->'contactgegevens'->k) not in ('string','null') or length(coalesce(p_data->'contactgegevens'->>k,''))>(case when k='bedrijf' then 160 else 40 end) then raise exception 'invalid_intake';end if;
  end loop;
 end if;
 foreach k in array array['vraagprijs','jaarhuur','oppervlakte'] loop
  if jsonb_typeof(p_data->k) not in ('number','null') then raise exception 'invalid_intake';end if;
  if jsonb_typeof(p_data->k)='number' then
   lim:=(p_data->>k)::numeric;
   if lim>(case k when 'vraagprijs' then 10000000000 when 'jaarhuur' then 1000000000 else 10000000 end) or lim<0 or (k<>'jaarhuur' and lim=0) or (k<>'oppervlakte' and lim<>trunc(lim)) then raise exception 'invalid_intake';end if;
  end if;
 end loop;
 perform pg_advisory_xact_lock(hashtextextended(p_issuer||':'||p_subject::text,741852964));
 select * into old from seller_v3_review.intakes where issuer=p_issuer and subject=p_subject and request_id=p_request;
 if found then if old.email<>p_email or old.gegevens<>p_data then raise exception 'intake_conflict' using errcode='23505';end if;return old.id;end if;
 if (select count(*) from seller_v3_review.intakes where issuer=p_issuer and subject=p_subject and received_at>now()-interval '24 hours')>=20 then raise exception 'intake_limit';end if;
 insert into seller_v3_review.intakes(issuer,subject,email,request_id,gegevens) values(p_issuer,p_subject,p_email,p_request,p_data) returning id into result;return result;
end $$;
create function seller_v3_review.own_intakes(p_issuer text,p_subject uuid,p_email text) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if seller_v3_review.intake_identity(p_issuer,p_subject,p_email) is distinct from true then raise exception 'intake_denied' using errcode='42501';end if;
 return (with x as (select *,row_number() over(order by received_at desc,id) n from seller_v3_review.intakes where issuer=p_issuer and subject=p_subject and email=p_email order by received_at desc,id limit 51)
 select jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object('id',id,'titel',gegevens->>'titel','status',status,'datum',to_char(received_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) order by n) filter(where n<=50),'[]'::jsonb),'meer',count(*)>50) from x);
end $$;
-- Conservative internal candidate guard: any matching legacy relation/contact email,
-- supplied company/person name or normalized phone requires existing CRM review.
-- Never use fuzzy matches as proof of identity.
create function seller_v3_review.can_create_intake_relation(p_email text,p_data jsonb) returns boolean language sql stable set search_path='' as $$
 select nullif(trim(p_data->'contactgegevens'->>'naam'),'') is not null
 and not exists(select 1 from public.relaties r where lower(trim(r.email))=p_email
 or lower(trim(r.bedrijfsnaam))=lower(trim(coalesce(nullif(p_data->'contactgegevens'->>'bedrijf',''),p_data->'contactgegevens'->>'naam')))
 or (length(regexp_replace(coalesce(p_data->'contactgegevens'->>'telefoon',''),'[^0-9]','','g'))>=7 and regexp_replace(coalesce(r.telefoon,''),'[^0-9]','','g')=regexp_replace(p_data->'contactgegevens'->>'telefoon','[^0-9]','','g')))
 and not exists(select 1 from public.relatie_contactpersonen c where lower(trim(c.email))=p_email
 or (length(regexp_replace(coalesce(p_data->'contactgegevens'->>'telefoon',''),'[^0-9]','','g'))>=7 and regexp_replace(coalesce(c.telefoon,''),'[^0-9]','','g')=regexp_replace(p_data->'contactgegevens'->>'telefoon','[^0-9]','','g')))
$$;
revoke all on function seller_v3_review.can_create_intake_relation(text,jsonb) from public;
create function seller_v3_review.admin_intakes(p_actor uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not seller_v3_review.admin_ok(p_actor) then raise exception 'admin_required' using errcode='42501';end if;
 return (with x as (select *,row_number() over(order by (status='ontvangen') desc,received_at desc,id) n from seller_v3_review.intakes order by (status='ontvangen') desc,received_at desc,id limit 51)
 select jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object('id',x.id,'subject',x.subject,'email',x.email,'gegevens',x.gegevens,'status',x.status,'datum',to_char(x.received_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'objectId',x.object_id,'nieuweRelatieMogelijk',x.status='ontvangen' and seller_v3_review.can_create_intake_relation(x.email,x.gegevens),
 'relaties',coalesce((select jsonb_agg(jsonb_build_object('relatieId',c.relatie_id,'contactId',c.contact_id,'relatie',c.relatie,'contact',c.contact)) from (select * from seller_v3_review.intake_contacts(x.email) limit 50)c),'[]'::jsonb),
 'objecten',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'titel',m.titel,'archief',m.archief)) from (select * from seller_v3_review.intake_matches(x.gegevens) limit 50)m),'[]'::jsonb),
 'meerMatches',(select count(*) from (select 1 from seller_v3_review.intake_contacts(x.email) limit 51)c)>50 or (select count(*) from (select 1 from seller_v3_review.intake_matches(x.gegevens) limit 51)m)>50) order by n) filter(where n<=50),'[]'::jsonb),'meer',count(*)>50) from x);
end $$;
create function seller_v3_review.process_intake(p_actor uuid,p_intake uuid,p_subject uuid,p_email text,p_relation uuid,p_contact uuid,p_object uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare i seller_v3_review.intakes%rowtype; result uuid; typed public.objecten%rowtype;
begin
 if not seller_v3_review.admin_ok(p_actor) then raise exception 'admin_required' using errcode='42501';end if;
 select * into i from seller_v3_review.intakes where id=p_intake for update;
 if not found or i.subject<>p_subject or i.email<>p_email or seller_v3_review.intake_identity(i.issuer,p_subject,p_email) is distinct from true or not seller_v3_review.contact_ok(p_relation,p_contact,p_email) then raise exception 'intake_denied' using errcode='42501';end if;
 if exists(select 1 from seller_v3_review.accounts a where a.issuer=i.issuer and a.subject=i.subject and (a.relation_id<>p_relation or a.contact_id<>p_contact)) then raise exception 'intake_denied' using errcode='42501';end if;
 if i.status='verwerkt' and i.relation_id=p_relation and i.contact_id=p_contact and (p_object is null or p_object=i.object_id) then return i.object_id;end if;
 if i.status<>'ontvangen' then raise exception 'intake_conflict' using errcode='23505';end if;
 -- Serialize candidates for the same normalized postcode/address. No overwrite of an existing object.
 perform pg_advisory_xact_lock(hashtextextended(seller_v3_review.intake_address(i.gegevens->>'postcode')||':'||seller_v3_review.intake_address(i.gegevens->>'adres'),741852965));
 if p_object is not null then
  if not exists(select 1 from seller_v3_review.intake_matches(i.gegevens)m where m.id=p_object and not m.archief) then raise exception 'intake_conflict' using errcode='23505';end if;
  result:=p_object;
 else
  if exists(select 1 from seller_v3_review.intake_matches(i.gegevens)) then raise exception 'intake_conflict' using errcode='23505';end if;
  typed:=jsonb_populate_record(null::public.objecten,jsonb_build_object('type_vastgoed',i.gegevens->>'type','verhuurstatus',nullif(i.gegevens->>'verhuur','onbekend')));
  insert into public.objecten(objectnaam,adres,postcode,plaats,type_vastgoed,status,aanbiedingswijze,anoniem,intern_vertrouwelijk,aanbieder_relatie_id,vraagprijs,huurinkomsten,oppervlakte,verhuurstatus,bron,interne_opmerkingen,aangemaakt_door,is_portefeuille,transformatiepotentie)
  values(i.gegevens->>'titel',i.gegevens->>'adres',i.gegevens->>'postcode',i.gegevens->>'plaats',typed.type_vastgoed,'te_beoordelen','off_market',true,true,p_relation,(i.gegevens->>'vraagprijs')::bigint,(i.gegevens->>'jaarhuur')::bigint,(i.gegevens->>'oppervlakte')::numeric,typed.verhuurstatus,'Bito Connect objectaanmelding','Aangeleverde, nog niet geverifieerde informatie. Opgegeven rol: '||(i.gegevens->>'rol')||E'\n'||(i.gegevens->>'toelichting'),p_actor,(i.gegevens->>'portefeuille')::boolean,(i.gegevens->>'transformatie')::boolean) returning id into result;
 end if;
 update seller_v3_review.intakes set status='verwerkt',reviewed_at=clock_timestamp(),reviewed_by=p_actor,object_id=result,relation_id=p_relation,contact_id=p_contact where id=i.id;return result;
end $$;
create function seller_v3_review.reject_intake(p_actor uuid,p_intake uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not seller_v3_review.admin_ok(p_actor) then raise exception 'admin_required' using errcode='42501';end if;
 update seller_v3_review.intakes set status='afgewezen',reviewed_at=clock_timestamp(),reviewed_by=p_actor where id=p_intake and status='ontvangen';
 if not found then raise exception 'intake_conflict' using errcode='23505';end if;return true;
end $$;
revoke all on function seller_v3_review.intake_identity(text,uuid,text),seller_v3_review.intake_address(text),seller_v3_review.intake_matches(jsonb),seller_v3_review.intake_contacts(text),seller_v3_review.submit_intake(text,uuid,text,uuid,jsonb),seller_v3_review.own_intakes(text,uuid,text),seller_v3_review.admin_intakes(uuid),seller_v3_review.process_intake(uuid,uuid,uuid,text,uuid,uuid,uuid),seller_v3_review.reject_intake(uuid,uuid) from public;

-- New relation + primary contact + object processing in one transaction, after
-- explicit internal review. Keep supplied name/company/phone as unverified values;
-- only the identity provider email is verified. No seller access granted.
create function seller_v3_review.process_intake_new_relation(p_actor uuid,p_intake uuid,p_subject uuid,p_email text,p_object uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare i seller_v3_review.intakes%rowtype; rel uuid; ct uuid; result uuid; person jsonb;
begin
 if not seller_v3_review.admin_ok(p_actor) then raise exception 'admin_required' using errcode='42501';end if;
 select * into i from seller_v3_review.intakes where id=p_intake for update;
 if not found or i.subject<>p_subject or i.email<>p_email or seller_v3_review.intake_identity(i.issuer,p_subject,p_email) is distinct from true then raise exception 'intake_denied' using errcode='42501';end if;
 if i.status='verwerkt' and i.relation_created and (p_object is null or p_object=i.object_id) then return i.object_id;end if;
 if i.status<>'ontvangen' then raise exception 'intake_conflict' using errcode='23505';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_email,741852966));
 -- Serialize candidate creation across different emails, so same-name/phone proposals cannot race.
 perform pg_advisory_xact_lock(741852967);
 if not seller_v3_review.can_create_intake_relation(p_email,i.gegevens) then raise exception 'intake_conflict' using errcode='23505';end if;
 person:=i.gegevens->'contactgegevens';
 insert into public.relaties(bedrijfsnaam,email,telefoon,contactpersoon,bron_relatie,aangemaakt_door)
 values(coalesce(nullif(trim(person->>'bedrijf'),''),trim(person->>'naam')),p_email,nullif(trim(person->>'telefoon'),''),trim(person->>'naam'),'Bito Connect objectaanmelding (contactgegevens opgegeven)',p_actor) returning id into rel;
 insert into public.relatie_contactpersonen(relatie_id,naam,email,telefoon,is_primair)
 values(rel,trim(person->>'naam'),p_email,nullif(trim(person->>'telefoon'),''),true) returning id into ct;
 result:=seller_v3_review.process_intake(p_actor,p_intake,p_subject,p_email,rel,ct,p_object);
 update seller_v3_review.intakes set relation_created=true where id=p_intake;
 return result;
end $$;
revoke all on function seller_v3_review.process_intake_new_relation(uuid,uuid,uuid,text,uuid) from public;
create function seller_v3_review.intake_summary(p_actor uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not seller_v3_review.admin_ok(p_actor) then raise exception 'admin_required' using errcode='42501';end if;
 return jsonb_build_object('teBeoordelen',(select count(*) from seller_v3_review.intakes where status='ontvangen'));
end $$;
revoke all on function seller_v3_review.intake_summary(uuid) from public;

-- pinned seller-intake-notifications-rehearsal.sql
-- Disposable acquisition notification integration, same default routing as conversations.

create function seller_v3_review.reconcile_intake_notifications() returns void language plpgsql security definer set search_path='' as $$
declare recipient uuid;
begin
 perform pg_advisory_xact_lock(741852968);
 recipient:=seller_v3_review.default_notification_admin();
 update public.notification_events e set resolved_at=clock_timestamp(),updated_at=clock_timestamp()
 where e.event_type='connect_seller_intake_due' and e.source_type='connect_seller_intake' and e.resolved_at is null
 and not exists(select 1 from seller_v3_review.intakes i where i.id::text=e.source_id and i.status='ontvangen' and e.user_id=recipient and coalesce((select in_app_enabled from public.notification_preferences where user_id=recipient),false));
 insert into public.notification_events(user_id,event_type,source_type,source_id,occurrence_key,title,body,priority,href,metadata)
 select recipient,'connect_seller_intake_due','connect_seller_intake',i.id::text,'connect_seller_intake_due:'||i.id,
 'Bito Connect · vastgoedaanmelding','Er is nieuw vastgoed aangemeld. Open de beveiligde beoordelingslijst.','normaal','/connect/instellingen?aanmeldingen=1',jsonb_build_object('in_app_only',true)
 from seller_v3_review.intakes i where i.status='ontvangen' and recipient is not null and coalesce((select in_app_enabled from public.notification_preferences where user_id=recipient),false)
 on conflict(user_id,occurrence_key) do update set resolved_at=null,updated_at=clock_timestamp() where public.notification_events.resolved_at is not null;
end $$;
create function seller_v3_review.intake_notification_trigger() returns trigger language plpgsql security definer set search_path='' as $$
begin perform seller_v3_review.reconcile_intake_notifications();return null;end $$;
create trigger seller_review_intake_notification after insert or update on seller_v3_review.intakes for each statement execute function seller_v3_review.intake_notification_trigger();
revoke all on function seller_v3_review.reconcile_intake_notifications(),seller_v3_review.intake_notification_trigger() from public;

-- pinned seller-intake-files-rehearsal.sql
-- Quarantine only. No download, no release to investors, no scan-success shortcut.
-- Binary storage is solely for this disposable review; live design needs private storage and scanner.

create table seller_v3_review.intake_files(
 id uuid primary key default gen_random_uuid(),intake_id uuid not null references seller_v3_review.intakes(id),
 request_id uuid not null,naam text not null,categorie text not null,mime text not null,
 data bytea not null check(octet_length(data) between 12 and 3145728),
 digest bytea generated always as (sha256(data)) stored,
 received_at timestamptz not null default clock_timestamp(),unique(intake_id,request_id)
);
alter table seller_v3_review.intake_files enable row level security;
revoke all on seller_v3_review.intake_files from public;
create function seller_v3_review.intake_file_list(p_intake uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object('id',id,'naam',naam,'categorie',categorie,'mime',mime,'bytes',octet_length(data),'datum',to_char(received_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'status','in_quarantaine') order by received_at,id),'[]'::jsonb)) from seller_v3_review.intake_files where intake_id=p_intake
$$;
create function seller_v3_review.own_intake_files(p_issuer text,p_subject uuid,p_email text,p_intake uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if seller_v3_review.intake_identity(p_issuer,p_subject,p_email) is distinct from true or not exists(select 1 from seller_v3_review.intakes where id=p_intake and issuer=p_issuer and subject=p_subject and email=p_email) then raise exception 'intake_denied' using errcode='42501';end if;
 return seller_v3_review.intake_file_list(p_intake);
end $$;
create function seller_v3_review.admin_intake_files(p_actor uuid,p_intake uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not seller_v3_review.admin_ok(p_actor) or not exists(select 1 from seller_v3_review.intakes where id=p_intake) then raise exception 'intake_denied' using errcode='42501';end if;
 return seller_v3_review.intake_file_list(p_intake);
end $$;
create function seller_v3_review.upload_intake_file(p_issuer text,p_subject uuid,p_email text,p_intake uuid,p_request uuid,p_name text,p_category text,p_mime text,p_data bytea) returns uuid language plpgsql security definer set search_path='' as $$
declare i seller_v3_review.intakes%rowtype; old seller_v3_review.intake_files%rowtype; result uuid; n integer;
begin
 if seller_v3_review.intake_identity(p_issuer,p_subject,p_email) is distinct from true or p_request is null then raise exception 'intake_denied' using errcode='42501';end if;
 select * into i from seller_v3_review.intakes where id=p_intake and issuer=p_issuer and subject=p_subject and email=p_email for update;
 if not found then raise exception 'intake_denied' using errcode='42501';end if;
 if p_name is null or length(p_name) not between 1 and 160 or trim(p_name)<>p_name or p_name~'[[:cntrl:]/]' or position(chr(92) in p_name)>0 or left(p_name,1)='.' or right(p_name,1)='.' or p_name~U&'[\202A-\202E\2066-\2069]' or p_category is null or p_category not in ('huurovereenkomst','huurlijst','plattegrond','foto','taxatie','overig') or p_mime is null or p_mime not in ('application/pdf','image/jpeg','image/png') or (p_category='foto' and p_mime='application/pdf') or p_data is null or octet_length(p_data) not between 12 and 3145728 then raise exception 'invalid_file';end if;
 if not (case p_mime when 'application/pdf' then lower(p_name)~'\.pdf$' and substring(p_data from 1 for 5)=decode('255044462d','hex') when 'image/jpeg' then lower(p_name)~'\.jpe?g$' and substring(p_data from 1 for 3)=decode('ffd8ff','hex') when 'image/png' then lower(p_name)~'\.png$' and substring(p_data from 1 for 8)=decode('89504e470d0a1a0a','hex') else false end) then raise exception 'invalid_file';end if;
 select * into old from seller_v3_review.intake_files where intake_id=i.id and request_id=p_request;
 if found then if old.naam<>p_name or old.categorie<>p_category or old.mime<>p_mime or old.digest<>sha256(p_data) then raise exception 'file_conflict' using errcode='23505';end if;return old.id;end if;
 if i.status<>'ontvangen' then raise exception 'intake_denied' using errcode='42501';end if;
 select count(*) into n from seller_v3_review.intake_files where intake_id=i.id;
 if n>=10 or (select coalesce(sum(octet_length(data)),0) from seller_v3_review.intake_files where intake_id=i.id)+octet_length(p_data)>20971520 then raise exception 'file_limit';end if;
 insert into seller_v3_review.intake_files(intake_id,request_id,naam,categorie,mime,data) values(i.id,p_request,p_name,p_category,p_mime,p_data) returning id into result;return result;
end $$;
revoke all on function seller_v3_review.intake_file_list(uuid),seller_v3_review.own_intake_files(text,uuid,text,uuid),seller_v3_review.admin_intake_files(uuid,uuid),seller_v3_review.upload_intake_file(text,uuid,text,uuid,uuid,text,text,text,bytea) from public;

-- pinned seller-intake-transfer-rehearsal.sql
-- Closed rehearsal, not a production migration. Separate scanner and transfer workers.

create table seller_v3_review.file_scans(
 file_id uuid primary key references seller_v3_review.intake_files(id),digest bytea not null,verdict text not null check(verdict in ('clean','blocked','error')),
 engine text not null check(length(engine) between 1 and 200),scanned_at timestamptz not null default clock_timestamp()
);
create table seller_v3_review.file_transfers(
 file_id uuid primary key references seller_v3_review.intake_files(id),object_id uuid not null references public.objecten(id),actor uuid not null,
 digest bytea not null,path text not null unique,requested_at timestamptz not null default clock_timestamp(),document_id uuid references public.object_documenten(id),completed_at timestamptz
);
alter table seller_v3_review.file_scans enable row level security;
alter table seller_v3_review.file_transfers enable row level security;
revoke all on seller_v3_review.file_scans,seller_v3_review.file_transfers from public;
create function seller_v3_review.scan_work(p_file uuid) returns table(data bytea,digest text,mime text) language sql stable security definer set search_path='' as $$
 select f.data,encode(f.digest,'hex'),f.mime from seller_v3_review.intake_files f join seller_v3_review.intakes i on i.id=f.intake_id left join seller_v3_review.file_scans s on s.file_id=f.id
 where seller_v3_review.pilot_open() and f.id=p_file and i.status in ('ontvangen','verwerkt') and (s.file_id is null or s.verdict='error' or (s.verdict='clean' and s.scanned_at<now()-interval '24 hours')) and not exists(select 1 from seller_v3_review.file_transfers t where t.file_id=f.id and t.document_id is not null)
$$;
create function seller_v3_review.record_scan(p_file uuid,p_digest text,p_verdict text,p_engine text) returns boolean language plpgsql security definer set search_path='' as $$
declare f seller_v3_review.intake_files%rowtype;
begin
 select * into f from seller_v3_review.intake_files where id=p_file for update;
 if not found or p_digest is distinct from encode(f.digest,'hex') or p_verdict is null or p_verdict not in ('clean','blocked','error') or p_engine is null or length(trim(p_engine)) not between 1 and 200 then raise exception 'scan_conflict';end if;
 if not exists(select 1 from seller_v3_review.scan_work(p_file)) then raise exception 'scan_not_available';end if;
 insert into seller_v3_review.file_scans(file_id,digest,verdict,engine) values(p_file,f.digest,p_verdict,trim(p_engine)) on conflict(file_id) do update set digest=excluded.digest,verdict=excluded.verdict,engine=excluded.engine,scanned_at=clock_timestamp();
 return true;
end $$;
create function seller_v3_review.transfer_scope(p_file uuid,p_object uuid,p_actor uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from seller_v3_review.intake_files f join seller_v3_review.intakes i on i.id=f.intake_id join public.objecten o on o.id=i.object_id join seller_v3_review.file_scans s on s.file_id=f.id
 where f.id=p_file and i.status='verwerkt' and o.id=p_object and o.soft_deleted_at is null and not o.is_archived
 and i.relation_id in(o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)
 and seller_v3_review.contact_ok(i.relation_id,i.contact_id,i.email) and seller_v3_review.admin_ok(p_actor)
 and s.verdict='clean' and s.digest=f.digest and s.scanned_at>=now()-interval '24 hours')
$$;
create function seller_v3_review.queue_intake_transfer(p_actor uuid,p_intake uuid,p_file uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare i seller_v3_review.intakes%rowtype; f seller_v3_review.intake_files%rowtype; ext text;
begin
 if not seller_v3_review.admin_ok(p_actor) then raise exception 'admin_required' using errcode='42501';end if;
 select * into i from seller_v3_review.intakes where id=p_intake for update;
 select * into f from seller_v3_review.intake_files where id=p_file and intake_id=p_intake for update;
 if not found or not seller_v3_review.transfer_scope(p_file,i.object_id,p_actor) then raise exception 'transfer_denied' using errcode='42501';end if;
 ext:=case f.mime when 'application/pdf' then '.pdf' when 'image/jpeg' then '.jpg' else '.png' end;
 insert into seller_v3_review.file_transfers(file_id,object_id,actor,digest,path) values(f.id,i.object_id,p_actor,f.digest,i.object_id||'/documenten/connect_'||f.id||ext) on conflict(file_id) do nothing;
 return true;
end $$;
create function seller_v3_review.transfer_work(p_file uuid) returns table(data bytea,digest text,mime text,path text) language sql stable security definer set search_path='' as $$
 select f.data,encode(f.digest,'hex'),f.mime,t.path from seller_v3_review.file_transfers t join seller_v3_review.intake_files f on f.id=t.file_id
 where t.file_id=p_file and t.document_id is null and t.digest=f.digest and seller_v3_review.transfer_scope(t.file_id,t.object_id,t.actor)
$$;
create function seller_v3_review.complete_intake_transfer(p_file uuid,p_digest text,p_path text) returns uuid language plpgsql security definer set search_path='' as $$
declare t seller_v3_review.file_transfers%rowtype; f seller_v3_review.intake_files%rowtype; d uuid; typed public.object_documenten%rowtype;
begin
 if not seller_v3_review.pilot_open() then raise exception 'transfer_denied' using errcode='42501';end if;
 select * into t from seller_v3_review.file_transfers where file_id=p_file for update;
 if not found or p_digest is distinct from encode(t.digest,'hex') or p_path is distinct from t.path then raise exception 'transfer_conflict';end if;
 if t.document_id is not null then return t.document_id;end if;
 select * into f from seller_v3_review.intake_files where id=p_file;
 if not seller_v3_review.transfer_scope(t.file_id,t.object_id,t.actor) or f.digest<>t.digest then raise exception 'transfer_denied' using errcode='42501';end if;
 typed:=jsonb_populate_record(null::public.object_documenten,jsonb_build_object('documenttype',case f.categorie when 'huurovereenkomst' then 'huurovereenkomst' when 'plattegrond' then 'plattegrond' when 'foto' then 'fotorapport' when 'taxatie' then 'taxatierapport' else 'anders' end));
 insert into public.object_documenten(object_id,documenttype,bestandsnaam,storage_path,bestandsgrootte_bytes,mime_type,vertrouwelijk,notities,geupload_door) values(t.object_id,typed.documenttype,f.naam,t.path,octet_length(f.data),f.mime,true,'Vertrouwelijk aangeleverd via Bito Connect. Categorie: '||f.categorie,t.actor) returning id into d;
 update seller_v3_review.file_transfers set document_id=d,completed_at=clock_timestamp() where file_id=p_file;
 return d;
end $$;
-- Both external and internal metadata omit storage paths, digests and raw contents.
create or replace function seller_v3_review.intake_file_list(p_intake uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object('id',f.id,'naam',f.naam,'categorie',f.categorie,'mime',f.mime,'bytes',octet_length(f.data),'datum',to_char(f.received_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'status',case when t.document_id is not null then 'overgenomen' when s.verdict='blocked' then 'geblokkeerd' when s.verdict='error' then 'controle_mislukt' when s.verdict='clean' and s.scanned_at>=now()-interval '24 hours' and t.file_id is not null then 'overname_gepland' when s.verdict='clean' and s.scanned_at>=now()-interval '24 hours' then 'scan_geslaagd' else 'in_quarantaine' end) order by f.received_at,f.id),'[]'::jsonb)) from seller_v3_review.intake_files f left join seller_v3_review.file_scans s on s.file_id=f.id left join seller_v3_review.file_transfers t on t.file_id=f.id where f.intake_id=p_intake
$$;
revoke all on function seller_v3_review.scan_work(uuid),seller_v3_review.record_scan(uuid,text,text,text),seller_v3_review.transfer_scope(uuid,uuid,uuid),seller_v3_review.queue_intake_transfer(uuid,uuid,uuid),seller_v3_review.transfer_work(uuid),seller_v3_review.complete_intake_transfer(uuid,text,text) from public;

 -- No new access to ANY existing CRM/portal tables, policies or roles.
 create role bito_connect_v3_closed_owner nologin noinherit nocreaterole nocreatedb nosuperuser nobypassrls noreplication;
 -- PostgreSQL grants the creating administrator ADMIN automatically; do not regrant it to itself.
 grant bito_connect_v3_closed_owner to postgres with inherit true, set true;
 revoke all on schema seller_v3_review from public,anon,authenticated,service_role;
 grant usage,create on schema seller_v3_review to bito_connect_v3_closed_owner;
 revoke all on all tables in schema seller_v3_review from public,anon,authenticated,service_role;
 revoke all on all sequences in schema seller_v3_review from public,anon,authenticated,service_role;
 revoke all on all functions in schema seller_v3_review from public,anon,authenticated,service_role;
 for item in select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='seller_v3_review' and c.relkind='r' loop
  execute format('alter table seller_v3_review.%I owner to bito_connect_v3_closed_owner',item.relname);
 end loop;
 for item in select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='seller_v3_review' and c.relkind='S' and c.relowner<>(select oid from pg_roles where rolname='bito_connect_v3_closed_owner') loop
  execute format('alter sequence seller_v3_review.%I owner to bito_connect_v3_closed_owner',item.relname);
 end loop;
 for item in select p.proname,pg_get_function_identity_arguments(p.oid) args from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='seller_v3_review' loop
  execute format('alter function seller_v3_review.%I(%s) owner to bito_connect_v3_closed_owner',item.proname,item.args);
 end loop;
 select count(*) into fn_count from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='seller_v3_review';
 select count(*) into table_count from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='seller_v3_review' and c.relkind='r';
 if fn_count<>62 or table_count<>13 or seller_v3_review.pilot_open() then raise exception 'Closed installation inventory mismatch';end if;
 if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='seller_v3_review' and c.relkind='r' and (not c.relrowsecurity or c.relowner<>(select oid from pg_roles where rolname='bito_connect_v3_closed_owner'))) then raise exception 'RLS/owner mismatch';end if;
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='seller_v3_review' and p.proowner<>(select oid from pg_roles where rolname='bito_connect_v3_closed_owner')) then raise exception 'Function owner mismatch';end if;
 -- Platform-global catalog roles had the same effective USAGE on a separate empty-schema probe.
 -- No new grants to them; RLS remains enabled, but existing platform BYPASSRLS is not revoked.
 if exists(select 1 from pg_roles r where not r.rolsuper and r.rolname not in ('postgres','bito_connect_v3_closed_owner','pg_read_all_data','pg_write_all_data','supabase_etl_admin','supabase_read_only_user') and has_schema_privilege(r.oid,'seller_v3_review','USAGE')) then raise exception 'Unexpected schema access';end if;
 if exists(select 1 from pg_roles r cross join pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='seller_v3_review' and not r.rolsuper and r.rolname not in ('postgres','bito_connect_v3_closed_owner') and has_function_privilege(r.oid,p.oid,'EXECUTE')) then raise exception 'Unexpected function execution rights';end if;
 if exists(select 1 from pg_auth_members m where (m.roleid=(select oid from pg_roles where rolname='bito_connect_v3_closed_owner') and m.member<>(select oid from pg_roles where rolname='postgres')) or m.member=(select oid from pg_roles where rolname='bito_connect_v3_closed_owner')) then raise exception 'Unexpected owner role membership';end if;
 if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','auth','storage') and c.relkind in ('r','p','v','m','f') and (has_table_privilege('bito_connect_v3_closed_owner',c.oid,'SELECT') or has_table_privilege('bito_connect_v3_closed_owner',c.oid,'INSERT') or has_table_privilege('bito_connect_v3_closed_owner',c.oid,'UPDATE') or has_table_privilege('bito_connect_v3_closed_owner',c.oid,'DELETE'))) then raise exception 'Owner has existing data access';end if;
 if exists(select 1 from seller_v3_review.notification_primary) then raise exception 'Unexpected primary assignment';end if;
 -- New role has no direct CRM access and sealed gate cannot be switched on.
 if mode='rollback' then raise exception using errcode='PZ001',message='Intentional closed installation rollback';end if;
 perform set_config('bito.connect_closed_result',jsonb_build_object('status','SEALED_INSTALLED','tables',table_count,'functions',fn_count)::text,true);
 exception when sqlstate 'PZ001' then
 if mode<>'rollback' or to_regnamespace('seller_v3_review') is not null or exists(select 1 from pg_roles where rolname='bito_connect_v3_closed_owner') then raise exception 'Closed installation rollback failed';end if;
 perform set_config('bito.connect_closed_result',jsonb_build_object('status','PASS_ROLLED_BACK','tables',table_count,'functions',fn_count)::text,true);
 end;
end $bito_closed$;
select current_setting('bito.connect_closed_result',true) result,to_regnamespace('seller_v3_review') is not null schema_present;
