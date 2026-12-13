\set ON_ERROR_STOP on
-- CI only, not a production migration. Rollback at caller.
do $$ begin
 if current_database()<>'portal_ci' or to_regnamespace('seller_v3_fixture') is null or to_regnamespace('seller_v3_review') is not null then
  raise exception 'Disposable seller rehearsal required';
 end if;
end $$;
create schema seller_v3_review;
revoke all on schema seller_v3_review from public;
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
 select exists(select 1 from public.user_roles where user_id=$1 and role='admin')
$$;
create function seller_v3_review.contact_ok(rel uuid,contact uuid,email text) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.relaties r join public.relatie_contactpersonen c on c.relatie_id=r.id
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
 or iss is distinct from 'https://abcdefghijklmnopqrst.supabase.co/auth/v1' or not seller_v3_review.contact_ok(rel,contact,email) then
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
