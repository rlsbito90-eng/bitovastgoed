-- DISPOSABLE REVIEW ONLY. Synthetic isolated executors and transports.
do $guard$ begin
 if current_database()<>'portal_ci' or current_user<>'postgres' or session_user<>'postgres'
 or not exists(select 1 from pg_roles where rolname=current_user and rolsuper)
 then raise exception 'Wrong brokerage runtime review target';end if;
end $guard$;
create role bito_review_brokerage_reader nologin noinherit nosuperuser nobypassrls;
create role bito_review_brokerage_writer nologin noinherit nosuperuser nobypassrls;
create role bito_review_brokerage_read_transport nologin noinherit nosuperuser nobypassrls;
create role bito_review_brokerage_write_transport nologin noinherit nosuperuser nobypassrls;
grant usage on schema bito_portal_private to bito_review_brokerage_reader,bito_review_brokerage_writer,bito_review_brokerage_read_transport,bito_review_brokerage_write_transport;
grant usage on schema public to bito_review_brokerage_reader,bito_review_brokerage_writer;
grant select(user_id,role) on public.user_roles to bito_review_brokerage_reader,bito_review_brokerage_writer;
grant select(id,soft_deleted_at,is_archived) on public.objecten to bito_review_brokerage_reader,bito_review_brokerage_writer;
grant select(id,soft_deleted_at) on public.relaties to bito_review_brokerage_writer;
grant select(id,object_id,relatie_id,deal_id,currency,bedrag) on public.biedingen to bito_review_brokerage_writer;
grant select(id,object_id,relatie_id,soft_deleted_at,is_archived) on public.deals to bito_review_brokerage_writer;
-- Explicit source RLS policies are required on the real CRM tables. Column
-- grants above remain narrower than a table-wide SELECT. Only internal
-- executors, never a transport or the browser, receive these policies.
create policy brokerage_review_admin_source on public.user_roles for select to bito_review_brokerage_reader,bito_review_brokerage_writer using(role='admin'::public.app_role);
create policy brokerage_review_object_source on public.objecten for select to bito_review_brokerage_reader,bito_review_brokerage_writer using(soft_deleted_at is null);
create policy brokerage_review_relation_source on public.relaties for select to bito_review_brokerage_reader,bito_review_brokerage_writer using(soft_deleted_at is null);
create policy brokerage_review_deal_source on public.deals for select to bito_review_brokerage_reader,bito_review_brokerage_writer using(soft_deleted_at is null);
create policy brokerage_review_bid_source on public.biedingen for select to bito_review_brokerage_reader,bito_review_brokerage_writer using(currency='EUR');
grant select on bito_portal_private.brokerage_streams,bito_portal_private.brokerage_revisions to bito_review_brokerage_reader,bito_review_brokerage_writer;
grant insert on bito_portal_private.brokerage_streams,bito_portal_private.brokerage_revisions to bito_review_brokerage_writer;
create policy brokerage_review_select_stream on bito_portal_private.brokerage_streams for select to bito_review_brokerage_reader,bito_review_brokerage_writer using(true);
create policy brokerage_review_select_revision on bito_portal_private.brokerage_revisions for select to bito_review_brokerage_reader,bito_review_brokerage_writer using(true);
create policy brokerage_review_insert_stream on bito_portal_private.brokerage_streams for insert to bito_review_brokerage_writer with check(true);
create policy brokerage_review_insert_revision on bito_portal_private.brokerage_revisions for insert to bito_review_brokerage_writer with check(true);
-- Actor argument MUST come from a verified internal session in a future server.
-- These private facades are not callable from a browser or external portal.
create function bito_portal_private.review_brokerage_history(p_actor uuid,p_object uuid,p_stream uuid,p_before integer)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $fn$
begin
 if p_actor is null or not exists(select 1 from public.user_roles where user_id=p_actor and role::text='admin')
 or p_object is null or not exists(select 1 from public.objecten where id=p_object and soft_deleted_at is null)
 or p_stream is null or not exists(select 1 from bito_portal_private.brokerage_streams where id=p_stream and object_id=p_object)
 or (p_before is not null and p_before<1) then raise exception 'Brokerage access denied' using errcode='42501';end if;
 return (select coalesce(jsonb_agg(to_jsonb(r) order by r.revision desc),'[]'::jsonb) from
 (select * from bito_portal_private.brokerage_revisions where stream_id=p_stream and (p_before is null or revision<p_before) order by revision desc limit 50) r);
end $fn$;
create function bito_portal_private.review_brokerage_list(p_actor uuid,p_object uuid,p_after uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $fn$
begin
 if p_actor is null or not exists(select 1 from public.user_roles where user_id=p_actor and role::text='admin')
 or p_object is null or not exists(select 1 from public.objecten where id=p_object and soft_deleted_at is null)
 then raise exception 'Brokerage access denied' using errcode='42501';end if;
 return (select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]'::jsonb) from
 (select s.id,s.object_id,s.payer_id,s.payer_side,r.revision,r.status,r.gross_cents,r.bito_share_bp
 from bito_portal_private.brokerage_streams s
 join lateral(select revision,status,gross_cents,bito_share_bp from bito_portal_private.brokerage_revisions where stream_id=s.id order by revision desc limit 1) r on true
 where s.object_id=p_object and (p_after is null or s.id>p_after) order by s.id limit 50) x);
end $fn$;
create function bito_portal_private.review_brokerage_append(p_actor uuid,p_object uuid,p_stream uuid,p_payer uuid,p_side text,p_expected integer,p_payload jsonb)
returns jsonb language plpgsql volatile security definer set search_path=pg_catalog as $fn$
declare sid uuid; actual integer; nextrev integer; q record;
begin
 if p_actor is null or not exists(select 1 from public.user_roles where user_id=p_actor and role::text='admin')
 or p_object is null or not exists(select 1 from public.objecten where id=p_object and soft_deleted_at is null and not is_archived)
 or p_payer is null or not exists(select 1 from public.relaties where id=p_payer and soft_deleted_at is null)
 or p_side is null or p_side not in ('koper','verkoper') then raise exception 'Brokerage access denied' using errcode='42501';end if;
 if p_expected is null or p_expected not between 0 and 2147483645 or jsonb_typeof(p_payload) is distinct from 'object'
 then raise exception 'Invalid command' using errcode='22023';end if;
 if (select count(*) from jsonb_object_keys(p_payload))<>13
 or not(p_payload ?& array['status','basis_kind','basis_cents','basis_description','rate_bp','fixed_cents','bito_share_bp','partner_allocations','bid_id','deal_id','exact_terms','evidence_reference','change_reason'])
 then raise exception 'Invalid command fields' using errcode='22023';end if;
 if exists(select 1 from jsonb_each(p_payload) j where
 (j.key in ('basis_cents','rate_bp','fixed_cents','bito_share_bp') and jsonb_typeof(j.value) not in ('number','null'))
 or (j.key not in ('basis_cents','rate_bp','fixed_cents','bito_share_bp','partner_allocations') and jsonb_typeof(j.value) not in ('string','null')))
 or jsonb_typeof(p_payload->'partner_allocations') is distinct from 'array'
 then raise exception 'Invalid command types' using errcode='22023';end if;
 select * into q from jsonb_to_record(p_payload) as x(status text,basis_kind text,basis_cents bigint,basis_description text,rate_bp integer,fixed_cents bigint,bito_share_bp integer,partner_allocations jsonb,bid_id uuid,deal_id uuid,exact_terms text,evidence_reference text,change_reason text);
 if p_stream is null then
  if p_expected<>0 or q.status is distinct from 'concept' then raise exception 'New stream requires concept' using errcode='22023';end if;
  insert into bito_portal_private.brokerage_streams(object_id,payer_id,payer_side,created_by) values(p_object,p_payer,p_side,p_actor) returning id into sid;
 else
  sid:=p_stream;
  perform pg_advisory_xact_lock(hashtextextended(sid::text,78219));
  if not exists(select 1 from bito_portal_private.brokerage_streams where id=sid and object_id=p_object and payer_id=p_payer and payer_side=p_side) then raise exception 'Brokerage scope mismatch' using errcode='42501';end if;
  -- Hold amendments and termination of checked legal agreements until a separate reviewed policy exists.
  if exists(select 1 from bito_portal_private.brokerage_revisions where stream_id=sid and status='akkoord_gecontroleerd') then raise exception 'Checked agreement locked for review' using errcode='55000';end if;
 end if;
 select coalesce(max(revision),0) into actual from bito_portal_private.brokerage_revisions where stream_id=sid;
 if actual<>p_expected then raise exception 'Revision conflict' using errcode='40001';end if;
 if q.status in ('voorgesteld','akkoord_gecontroleerd') and (q.exact_terms is null or length(trim(q.exact_terms))=0) then raise exception 'Exact terms required' using errcode='23514';end if;
 nextrev:=actual+1;
 insert into bito_portal_private.brokerage_revisions(stream_id,revision,status,basis_kind,basis_cents,basis_description,rate_bp,fixed_cents,bito_share_bp,partner_allocations,bid_id,deal_id,exact_terms,evidence_reference,change_reason,created_by)
 values(sid,nextrev,q.status,q.basis_kind,q.basis_cents,q.basis_description,q.rate_bp,q.fixed_cents,q.bito_share_bp,q.partner_allocations,q.bid_id,q.deal_id,q.exact_terms,q.evidence_reference,q.change_reason,p_actor);
 return jsonb_build_object('streamId',sid,'revision',nextrev);
end $fn$;
alter function bito_portal_private.review_brokerage_history(uuid,uuid,uuid,integer) owner to bito_review_brokerage_reader;
alter function bito_portal_private.review_brokerage_list(uuid,uuid,uuid) owner to bito_review_brokerage_reader;
alter function bito_portal_private.review_brokerage_append(uuid,uuid,uuid,uuid,text,integer,jsonb) owner to bito_review_brokerage_writer;
revoke all on function bito_portal_private.review_brokerage_history(uuid,uuid,uuid,integer),bito_portal_private.review_brokerage_list(uuid,uuid,uuid),bito_portal_private.review_brokerage_append(uuid,uuid,uuid,uuid,text,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function bito_portal_private.review_brokerage_history(uuid,uuid,uuid,integer),bito_portal_private.review_brokerage_list(uuid,uuid,uuid) to bito_review_brokerage_read_transport;
grant execute on function bito_portal_private.review_brokerage_append(uuid,uuid,uuid,uuid,text,integer,jsonb) to bito_review_brokerage_write_transport;
