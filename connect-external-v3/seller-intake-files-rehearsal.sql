-- Quarantine only. No download, no release to investors, no scan-success shortcut.
-- Binary storage is solely for this disposable review; live design needs private storage and scanner.
do $$ begin if current_database()<>'portal_ci' or to_regnamespace('seller_v3_fixture') is null then raise exception 'Disposable seller rehearsal required';end if;end $$;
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
grant execute on function seller_v3_review.own_intake_files(text,uuid,text,uuid),seller_v3_review.upload_intake_file(text,uuid,text,uuid,uuid,text,text,text,bytea) to seller_v3_ci_reader;
grant execute on function seller_v3_review.admin_intake_files(uuid,uuid) to seller_v3_ci_admin;
