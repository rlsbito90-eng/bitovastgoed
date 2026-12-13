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
 -- No buyer identities, internal proposals, conditions or notes. Unknown/expired records excluded.
 select count(*),coalesce(jsonb_agg(jsonb_build_object('referentie','B-'||x.seq,'bedrag',x.bedrag,'status',x.status) order by x.seq),'[]'::jsonb) into n_bids,bids
 from (select row_number() over(order by br.received_at,br.id) seq,b.bedrag,case when b.status::text in ('geaccepteerd','afgewezen','ingetrokken') then b.status::text when b.bod_karakter::text='indicatief' then 'indicatief' else 'definitief' end status
 from bito_portal_private.bid_receipts br join public.biedingen b on b.id=br.bid_id and b.object_id=p_object
 where br.publication_id=p.id and br.revision=p.revision and b.richting::text='van_koper' and b.currency='EUR' and b.bedrag between 1 and 10000000000 and b.bedrag=trunc(b.bedrag) and b.bod_karakter::text in ('indicatief','formeel') and b.status::text in ('ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd','geaccepteerd','afgewezen','ingetrokken')) x;
 if n_bids>100 then raise exception 'bid_limit';end if;
 return jsonb_build_object('titel',p.titel,'regio',p.regio,'vraagprijs',p.vraagprijs,'status',case when n_bids>0 then 'in_onderhandeling' else 'gepubliceerd' end,'interesse',n_interest,'bezichtigingen',n_view,'biedingen',bids,'documenten','[]'::jsonb);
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
 if current_projection is null or current_projection is distinct from p_preview then raise exception 'source_preview_conflict';end if;
 return seller_v3_review.release(p_actor,p_account,p_object,p_expected,current_projection);
end $$;
revoke all on function seller_v3_review.request_access(text,uuid,text),seller_v3_review.approve_application(uuid,text,uuid,uuid,uuid,text),seller_v3_review.source_projection(uuid,uuid,uuid),seller_v3_review.source_directory(uuid),seller_v3_review.release_source(uuid,uuid,uuid,integer,jsonb) from public;
