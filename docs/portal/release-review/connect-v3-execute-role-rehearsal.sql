-- ROLLBACK ONLY. No runtime, login, owner rights, RLS policy, or CRM changes.
-- Source transport/worker commit e4cf65abcdfdf545ad41f7777020b01b4eba789e.
-- Target: non-default Connect staging branch omdxaxicsolspjzbsjfb ONLY; verify inventory externally.
do $rehearsal$
declare
  candidate_roles constant text[] := array['bito_v3_seller_exec','bito_v3_admin_exec','bito_v3_scan_exec','bito_v3_transfer_exec'];
  allowed constant jsonb := (select jsonb_agg(jsonb_build_object('role',r,'signature',s)) from (values
('bito_v3_seller_exec','seller_v3_review.request_access(text,uuid,text)'),
('bito_v3_seller_exec','seller_v3_review.read_photo(text,uuid,text,uuid,uuid)'),
('bito_v3_seller_exec','seller_v3_review.seller_conversation(text,uuid,text,uuid)'),
('bito_v3_seller_exec','seller_v3_review.seller_message(text,uuid,text,uuid,uuid,text)'),
('bito_v3_seller_exec','seller_v3_review.own_intakes(text,uuid,text)'),
('bito_v3_seller_exec','seller_v3_review.submit_intake(text,uuid,text,uuid,jsonb)'),
('bito_v3_seller_exec','seller_v3_review.own_intake_files(text,uuid,text,uuid)'),
('bito_v3_seller_exec','seller_v3_review.upload_intake_file(text,uuid,text,uuid,uuid,text,text,text,bytea)'),
('bito_v3_seller_exec','seller_v3_review.read_dashboard(text,uuid,text)'),
('bito_v3_admin_exec','seller_v3_review.admin_state(uuid)'),
('bito_v3_admin_exec','seller_v3_review.source_directory(uuid)'),
('bito_v3_admin_exec','seller_v3_review.approve_application(uuid,text,uuid,uuid,uuid,text)'),
('bito_v3_admin_exec','seller_v3_review.release_source(uuid,uuid,uuid,integer,jsonb)'),
('bito_v3_admin_exec','seller_v3_review.assign_notification(uuid,uuid,uuid,boolean)'),
('bito_v3_admin_exec','seller_v3_review.intake_summary(uuid)'),
('bito_v3_admin_exec','seller_v3_review.process_intake_new_relation(uuid,uuid,uuid,text,uuid)'),
('bito_v3_admin_exec','seller_v3_review.queue_intake_transfer(uuid,uuid,uuid)'),
('bito_v3_admin_exec','seller_v3_review.admin_intake_files(uuid,uuid)'),
('bito_v3_admin_exec','seller_v3_review.admin_intakes(uuid)'),
('bito_v3_admin_exec','seller_v3_review.process_intake(uuid,uuid,uuid,text,uuid,uuid,uuid)'),
('bito_v3_admin_exec','seller_v3_review.reject_intake(uuid,uuid)'),
('bito_v3_admin_exec','seller_v3_review.admin_inbox(uuid,boolean)'),
('bito_v3_admin_exec','seller_v3_review.admin_conversation(uuid,uuid,uuid)'),
('bito_v3_admin_exec','seller_v3_review.admin_reply(uuid,uuid,uuid,uuid,text)'),
('bito_v3_admin_exec','seller_v3_review.share_update(uuid,uuid,uuid,text,text)'),
('bito_v3_admin_exec','seller_v3_review.withdraw_update(uuid,uuid,uuid,uuid)'),
('bito_v3_admin_exec','seller_v3_review.withdraw(uuid,uuid,uuid)'),
('bito_v3_admin_exec','seller_v3_review.close_account(uuid,uuid,integer,text)'),
('bito_v3_scan_exec','seller_v3_review.scan_work(uuid)'),
('bito_v3_scan_exec','seller_v3_review.record_scan(uuid,text,text,text)'),
('bito_v3_transfer_exec','seller_v3_review.transfer_work(uuid)'),
('bito_v3_transfer_exec','seller_v3_review.complete_intake_transfer(uuid,text,text)')
  ) v(r,s));
  item record; candidate text; target oid; expected int; verified int := 0;
begin
  if current_user <> 'postgres' or session_user <> 'postgres'
     or (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='seller_v3_review') <> 62
     or not exists(select 1 from seller_v3_review.pilot_control where singleton and staging_ref='omdxaxicsolspjzbsjfb' and not runtime_enabled)
     or not exists(select 1 from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass and conname='seller_v3_sealed_runtime' and convalidated)
     or exists(select 1 from pg_roles where rolname=any(candidate_roles))
     or exists(select 1 from seller_v3_review.accounts)
     or exists(select 1 from seller_v3_review.applications)
     or exists(select 1 from seller_v3_review.intake_files)
     then raise exception 'Sealed staging prerequisite failed'; end if;
  if jsonb_array_length(allowed) <> 32 then raise exception 'Unexpected allowlist size'; end if;
  begin
    foreach candidate in array candidate_roles loop
      execute format('create role %I nologin noinherit nocreaterole nocreatedb nosuperuser nobypassrls noreplication',candidate);
      execute format('grant usage on schema seller_v3_review to %I',candidate);
    end loop;
    for item in select a.role,a.signature from jsonb_to_recordset(allowed) a(role text,signature text) loop
      target:=to_regprocedure(item.signature);
      if target is null or not exists(select 1 from pg_proc p where p.oid=target and p.prosecdef and p.proowner=(select oid from pg_roles where rolname='bito_connect_v3_closed_owner')) then
        raise exception 'Missing or unsafe entrypoint: %',item.signature;
      end if;
      execute format('grant execute on function %s to %I',target::regprocedure,item.role);
    end loop;
    -- Test the entire role/function cross-product, including all denied helpers.
    foreach candidate in array candidate_roles loop
      if exists(select 1 from pg_roles where rolname=candidate and (rolcanlogin or rolinherit or rolcreaterole or rolcreatedb or rolsuper or rolbypassrls or rolreplication))
         or exists(select 1 from pg_auth_members m where m.member=(select oid from pg_roles where rolname=candidate) or (m.roleid=(select oid from pg_roles where rolname=candidate) and m.member<>(select oid from pg_roles where rolname='postgres')))
         then raise exception 'Role boundary mismatch: %',candidate; end if;
      for item in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='seller_v3_review' loop
        if has_function_privilege(candidate,item.oid,'EXECUTE') is distinct from exists(select 1 from jsonb_to_recordset(allowed) a(role text,signature text) where a.role=candidate and to_regprocedure(a.signature)=item.oid) then
          raise exception 'Function boundary mismatch: %, %',candidate,item.oid::regprocedure;
        end if;
        verified:=verified+1;
      end loop;
      if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where n.nspname in ('seller_v3_review','public','bito_portal_private','auth','storage') and c.relkind in ('r','p','v','m','f')
        and (has_table_privilege(candidate,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        or has_any_column_privilege(candidate,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) then
        raise exception 'Unexpected direct data access: %',candidate;
      end if;
      if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='seller_v3_review' and case when c.relkind='S' then has_sequence_privilege(candidate,c.oid,'USAGE,SELECT,UPDATE') else false end) then
        raise exception 'Unexpected sequence access: %',candidate;
      end if;
    end loop;
    if verified<>248 or seller_v3_review.pilot_open() then raise exception 'Unexpected test count or open runtime';end if;
    raise exception using errcode='PZ002',message='Intentional role rehearsal rollback';
  exception when sqlstate 'PZ002' then
    if exists(select 1 from pg_roles where rolname=any(candidate_roles)) or seller_v3_review.pilot_open() then
      raise exception 'Rollback incomplete';
    end if;
    perform set_config('bito.v3_role_rehearsal',jsonb_build_object('status','PASS_ROLLED_BACK','roles',4,'allowlisted',32,'denied',216,'checks',verified)::text,true);
  end;
end $rehearsal$;
select current_setting('bito.v3_role_rehearsal',true) result;
