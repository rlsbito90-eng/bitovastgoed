-- Closed rehearsal, not a production migration. Separate scanner and transfer workers.
do $$ begin if current_database()<>'portal_ci' or to_regnamespace('seller_v3_fixture') is null then raise exception 'Disposable seller rehearsal required';end if;end $$;
create role seller_v3_ci_scanner nologin;
create role seller_v3_ci_transfer nologin;
grant usage on schema seller_v3_review to seller_v3_ci_scanner,seller_v3_ci_transfer;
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
 where f.id=p_file and i.status in ('ontvangen','verwerkt') and (s.file_id is null or s.verdict='error' or (s.verdict='clean' and s.scanned_at<now()-interval '24 hours')) and not exists(select 1 from seller_v3_review.file_transfers t where t.file_id=f.id and t.document_id is not null)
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
grant execute on function seller_v3_review.scan_work(uuid),seller_v3_review.record_scan(uuid,text,text,text) to seller_v3_ci_scanner;
grant execute on function seller_v3_review.transfer_work(uuid),seller_v3_review.complete_intake_transfer(uuid,text,text) to seller_v3_ci_transfer;
grant execute on function seller_v3_review.queue_intake_transfer(uuid,uuid,uuid) to seller_v3_ci_admin;
