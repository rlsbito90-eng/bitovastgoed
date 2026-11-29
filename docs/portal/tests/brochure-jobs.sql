\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
create table bito_portal_private.brochure_jobs(
 publication_id uuid not null,revision integer not null,
 status text not null default 'wachtrij' check(status in ('wachtrij','bezig','gereed','mislukt','vervallen')),
 attempts integer not null default 0 check(attempts between 0 and 3),
 next_attempt timestamptz not null default now(),
 lease_token uuid,lease_until timestamptz,
 primary key(publication_id,revision),
 foreign key(publication_id,revision) references bito_portal_private.publication_versions(publication_id,revision),
 check((status='bezig' and lease_token is not null and lease_until is not null) or (status<>'bezig' and lease_token is null and lease_until is null))
);
alter table bito_portal_private.brochure_jobs enable row level security;
revoke all on bito_portal_private.brochure_jobs from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_brochure_generator,portal_ci_publication_writer;
grant select,insert,update on bito_portal_private.brochure_jobs to portal_ci_publication_executor;
grant select,update on bito_portal_private.brochure_jobs to portal_ci_brochure_executor;
grant select on bito_portal_private.released_brochures to portal_ci_brochure_executor;
create policy job_publish on bito_portal_private.brochure_jobs for all to portal_ci_publication_executor using(true) with check(true);
create policy job_worker on bito_portal_private.brochure_jobs for all to portal_ci_brochure_executor using(true) with check(true);
create policy job_artifact on bito_portal_private.released_brochures for select to portal_ci_brochure_executor using(true);
-- Durable enqueue is part of the release transaction, not an in-memory callback.
create function bito_portal_private.enqueue_brochure()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status is distinct from old.status or new.released_revision is distinct from old.released_revision then
  update bito_portal_private.brochure_jobs set status='vervallen',lease_token=null,lease_until=null
  where publication_id=new.id and status in ('wachtrij','bezig','mislukt') and (new.status<>'gepubliceerd' or revision<>new.released_revision);
  if new.status='gepubliceerd' and new.released_revision is distinct from old.released_revision then
   insert into bito_portal_private.brochure_jobs(publication_id,revision) values(new.id,new.released_revision) on conflict do nothing;
  end if;
 end if;
 return new;
end $$;
create trigger publication_brochure_enqueue after update on bito_portal_private.publications for each row execute function bito_portal_private.enqueue_brochure();
-- One job per claim; row lock and lease prevent competing active claims.
-- Expired jobs are recoverable; at most 3 attempts.
create function bito_portal_private.runtime_claim_brochure_job()
returns table(id uuid,revision integer,lease uuid) language plpgsql security definer set search_path='' as $$
begin
 update bito_portal_private.brochure_jobs j set status='mislukt',lease_token=null,lease_until=null
 where j.status='bezig' and j.lease_until<=now() and j.attempts>=3;
 return query
 with candidate as (
  select j.publication_id,j.revision from bito_portal_private.brochure_jobs j
  where j.attempts<3 and ((j.status='wachtrij' and j.next_attempt<=now()) or (j.status='bezig' and j.lease_until<=now()))
  and bito_portal_private.runtime_brochure_input(j.publication_id,j.revision) is not null
  order by j.next_attempt,j.publication_id,j.revision limit 1 for update of j skip locked
 )
 update bito_portal_private.brochure_jobs j set status='bezig',attempts=j.attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '5 minutes'
 from candidate c where j.publication_id=c.publication_id and j.revision=c.revision
 returning j.publication_id,j.revision,j.lease_token;
end $$;
create function bito_portal_private.runtime_finish_brochure_job(p_id uuid,p_revision integer,p_lease uuid)
returns text language plpgsql security definer set search_path='' as $$
declare j bito_portal_private.brochure_jobs%rowtype; outcome text;
begin
 select * into j from bito_portal_private.brochure_jobs where publication_id=p_id and revision=p_revision for update;
 if not found or j.status<>'bezig' or j.lease_token is distinct from p_lease or j.lease_until<=now() then return 'verouderd';end if;
 if bito_portal_private.runtime_brochure_input(p_id,p_revision) is null then outcome:='vervallen';
 elsif exists(select 1 from bito_portal_private.released_brochures b where b.publication_id=p_id and b.revision=p_revision and b.active) then outcome:='gereed';
 elsif j.attempts>=3 then outcome:='mislukt';
 else outcome:='wachtrij';end if;
 update bito_portal_private.brochure_jobs set status=outcome,lease_token=null,lease_until=null,next_attempt=now()+make_interval(secs=>30*j.attempts) where publication_id=p_id and revision=p_revision;
 return outcome;
end $$;
grant create on schema bito_portal_private to portal_ci_publication_executor,portal_ci_brochure_executor;
alter function bito_portal_private.enqueue_brochure() owner to portal_ci_publication_executor;
alter function bito_portal_private.runtime_claim_brochure_job() owner to portal_ci_brochure_executor;
alter function bito_portal_private.runtime_finish_brochure_job(uuid,integer,uuid) owner to portal_ci_brochure_executor;
revoke create on schema bito_portal_private from portal_ci_publication_executor,portal_ci_brochure_executor;
revoke all on function bito_portal_private.enqueue_brochure(),bito_portal_private.runtime_claim_brochure_job(),bito_portal_private.runtime_finish_brochure_job(uuid,integer,uuid) from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_publication_writer,portal_ci_registration,portal_ci_review;
grant execute on function bito_portal_private.runtime_claim_brochure_job(),bito_portal_private.runtime_finish_brochure_job(uuid,integer,uuid) to portal_ci_brochure_generator;
commit;
