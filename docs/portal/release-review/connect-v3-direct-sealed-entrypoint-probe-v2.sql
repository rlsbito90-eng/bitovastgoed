-- Direct invocation regression for installed inactive V3 execution roles.
-- Runs only in sealed non-default staging. Every call rolls back independently.
-- No actual credentials, login, auth rows, real account or data mutations.
do $probe$
declare
 item record; candidate text; target regprocedure; arg text; args text; typ text;
 fake constant text:='00000000-0000-4000-8000-000000000001';
 issuer constant text:='https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1';
 results jsonb:='[]'; no_data boolean; state text; msg text; kind text; pname text; baseline text; after_probe text;
begin
 if current_user<>'postgres' or session_user<>'postgres'
 or not exists(select 1 from seller_v3_review.pilot_control where singleton and staging_ref='omdxaxicsolspjzbsjfb' and not runtime_enabled)
 or not exists(select 1 from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass and conname='seller_v3_sealed_runtime' and convalidated)
 or (select count(*) from pg_roles where rolname like 'bito_v3_%_exec' and not rolcanlogin and not rolbypassrls)<>4
 or exists(select 1 from pg_roles where rolname like 'bito_v3_%_login' and rolcanlogin)
 or exists(select 1 from seller_v3_review.accounts) or exists(select 1 from seller_v3_review.applications)
 or exists(select 1 from seller_v3_review.intake_files) or exists(select 1 from seller_v3_review.file_transfers)
 then raise exception 'Sealed staging required';end if;
 select md5(string_agg(row_to_json(m)::text,'|' order by m.roleid,m.member,m.grantor)) into baseline from pg_auth_members m;
 begin
  foreach candidate in array array['bito_v3_seller_exec','bito_v3_admin_exec','bito_v3_scan_exec','bito_v3_transfer_exec'] loop
   execute format('grant %I to postgres with set true, inherit false, admin false',candidate);
   if not pg_has_role('postgres',candidate,'SET') then raise exception 'Temporary SET membership failed';end if;
  end loop;
 for item in select r,s from (values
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
 ) v(r,s) loop
  target:=to_regprocedure(item.s);
  if target is null or not has_function_privilege(item.r,target,'EXECUTE') then raise exception 'Missing installed function grant';end if;
  select proname into kind from pg_proc where oid=target;
  args:='';
  for typ,pname in select format_type(t,null),p.proargnames[n] from pg_proc p cross join lateral unnest(p.proargtypes::oid[]) with ordinality as x(t,n) where p.oid=target order by n loop
   arg:=case typ when 'uuid' then quote_literal(fake)||'::uuid' when 'text' then quote_literal(case when pname in ('p_issuer','iss') then issuer when pname in ('p_email','email') then 'test@example.invalid' when pname='next_status' then 'suspended' when pname='p_verdict' then 'clean' when pname='p_digest' then repeat('0',64) when pname='p_mime' then 'application/pdf' else 'synthetic rehearsal' end)||'::text' when 'integer' then '1::integer' when 'boolean' then 'true' when 'jsonb' then quote_literal('{}')||'::jsonb' when 'bytea' then quote_literal('')||'::bytea' else null end;
   if arg is null then raise exception 'Unexpected input type';end if;
   args:=args||case when args='' then '' else ',' end||arg;
  end loop;
  begin
   execute format('set local role %I',item.r);
   if current_user<>item.r then raise exception 'Unexpected effective role';end if;
   if seller_v3_review.runtime_connection_check('omdxaxicsolspjzbsjfb',split_part(item.r,'_',3)) is distinct from false then raise exception 'Runtime unexpectedly open';end if;
   if kind in ('read_photo','scan_work','transfer_work') then
    execute format('select count(*)=0 from seller_v3_review.%I(%s)',kind,args) into no_data;
   else
    execute format('select seller_v3_review.%I(%s) is null',kind,args) into no_data;
   end if;
   state:='00000';msg:='returned';
   raise exception using errcode='PZ007',message='Intentional probe rollback';
  exception when sqlstate 'PZ007' then null;
  when others then get stacked diagnostics state=returned_sqlstate,msg=message_text;
   no_data:=null;
  end;
  if current_user<>'postgres' then raise exception 'Role reset failed';end if;
  results:=results||jsonb_build_array(jsonb_build_object('role',item.r,'function',kind,'state',state,'message',msg,'no_data',no_data,
   'classification',case when state='00000' and kind in ('read_photo','scan_work','transfer_work','read_dashboard') and no_data then 'empty'
     when state='42501' and msg in ('admin_required','conversation_denied','intake_denied','invalid_identity','transfer_denied','seller_scope_denied') then 'explicit_denial'
     when state='P0001' and msg in ('scan_conflict','scan_not_available') and kind='record_scan' then 'explicit_conflict'
     when state='42501' and msg like 'permission denied%' then 'missing_dependency'
     else 'review' end));
 end loop;
 if jsonb_array_length(results)<>32 or seller_v3_review.pilot_open() then raise exception 'Incomplete probe';end if;
 raise exception using errcode='PZ008',message='Intentional temporary SET membership rollback';
 exception when sqlstate 'PZ008' then null;
 end;
 select md5(string_agg(row_to_json(m)::text,'|' order by m.roleid,m.member,m.grantor)) into after_probe from pg_auth_members m;
 if baseline is distinct from after_probe then raise exception 'Membership rollback incomplete';end if;
 perform set_config('bito.v3_direct_result',results::text,true);
end $probe$;
select current_setting('bito.v3_direct_result',true) result;
