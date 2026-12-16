-- Closed V3 connection foundation. Production sealed foundation ONLY; no passwords, login, owner grants,
-- external accounts, operational RLS or runtime activation.
-- Exact 32 business signatures from 5324ed746e1b18684154232cacea3b677ae251f3.
-- Adapter source 940fc25ad14c36484fa1226c29e11572f073a583.
-- Default is rollback. Set the transaction-local mode to install only for the reviewed migration.
do $connection$
declare
 mode constant text:=coalesce(nullif(current_setting('bito.v3_connection_mode',true),''),'rollback');
 kinds constant text[]:=array['seller','admin','scan','transfer'];
 owner_role constant text:='bito_connect_v3_closed_owner';
 expected constant jsonb:=(select jsonb_agg(jsonb_build_object('role',r,'signature',s)) from (values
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
('bito_v3_transfer_exec','seller_v3_review.complete_intake_transfer(uuid,text,text)'),
('bito_v3_seller_exec','seller_v3_review.runtime_connection_check(text,text)'),
('bito_v3_admin_exec','seller_v3_review.runtime_connection_check(text,text)'),
('bito_v3_scan_exec','seller_v3_review.runtime_connection_check(text,text)'),
('bito_v3_transfer_exec','seller_v3_review.runtime_connection_check(text,text)')
 ) v(r,s));
 k text; ex text; log text; candidate text; item record; target oid; checks int:=0; role_count int:=0;
 before_acl text; after_acl text; before_count int; result_status text;
begin
 if mode not in ('rollback','install') or current_user<>'postgres' or session_user<>'postgres'
 or current_setting('bito.v3_target_project',true) is distinct from 'vyjocdlwfxrblusfngfq'
 or not (select count(*)=1 and bool_and(enabled=false and external_issuer is null) from bito_portal_private.settings)
 or (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='seller_v3_review')<>62
 or not exists(select 1 from seller_v3_review.pilot_control where singleton and staging_ref='vyjocdlwfxrblusfngfq' and external_issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1' and not runtime_enabled)
 or not exists(select 1 from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass and conname='seller_v3_sealed_runtime' and convalidated)
 or exists(select 1 from pg_roles where rolname like 'bito_v3_%')
 or exists(select 1 from seller_v3_review.accounts) or exists(select 1 from seller_v3_review.applications)
 or exists(select 1 from seller_v3_review.intake_files) or exists(select 1 from seller_v3_review.file_transfers)
 then raise exception 'Sealed production prerequisite failed';end if;
 -- Existing CRM/portal/auth/storage ACL and policies must remain identical.
 select md5(string_agg(x,'|' order by x)) into before_acl from (
 select 'c:'||c.oid||':'||coalesce(c.relacl::text,'') x from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','auth','storage')
 union all select 'a:'||a.attrelid||':'||a.attnum||':'||coalesce(a.attacl::text,'') from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','auth','storage') and a.attnum>0
 union all select 'p:'||p.oid||':'||coalesce(p.proacl::text,'') from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','bito_portal_private','auth','storage')
 union all select 'n:'||n.oid||':'||coalesce(n.nspacl::text,'') from pg_namespace n where n.nspname in ('public','bito_portal_private','auth','storage')
 union all select 'r:'||p.oid||':'||p.polroles::text||':'||coalesce(p.polqual::text,'')||':'||coalesce(p.polwithcheck::text,'') from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','auth','storage')
 ) a;
 begin
  -- No broad security-definer data access: private gate reads only existing sealed control.
  create function seller_v3_review.runtime_connection_check(p_ref text,p_kind text) returns boolean
  language sql stable security definer set search_path='' as $gate$
   select coalesce(p_ref='vyjocdlwfxrblusfngfq' and p_kind in ('seller','admin','scan','transfer')
     and session_user::text='bito_v3_'||p_kind||'_login'
     and current_setting('role',true)='bito_v3_'||p_kind||'_exec'
     and exists(select 1 from seller_v3_review.pilot_control c where c.singleton
      and c.staging_ref=p_ref and c.external_issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1' and c.runtime_enabled),false)
  $gate$;
  alter function seller_v3_review.runtime_connection_check(text,text) owner to bito_connect_v3_closed_owner;
  revoke all on function seller_v3_review.runtime_connection_check(text,text) from public,anon,authenticated,service_role;
  foreach k in array kinds loop
   ex:='bito_v3_'||k||'_exec';log:='bito_v3_'||k||'_login';
   execute format('create role %I nologin noinherit nocreaterole nocreatedb nosuperuser nobypassrls noreplication',ex);
   execute format('create role %I nologin noinherit nocreaterole nocreatedb nosuperuser nobypassrls noreplication',log);
   execute format('grant %I to %I with inherit false, set true, admin false',ex,log);
   execute format('grant usage on schema seller_v3_review to %I',ex);
  end loop;
  for item in select a.role,a.signature from jsonb_to_recordset(expected) a(role text,signature text) loop
   target:=to_regprocedure(item.signature);
   if target is null or not exists(select 1 from pg_proc where oid=target and prosecdef and proowner=owner_role::regrole) then raise exception 'Missing or unsafe entrypoint: %',item.signature;end if;
   execute format('grant execute on function %s to %I',target::regprocedure,item.role);
  end loop;
  foreach k in array kinds loop
   ex:='bito_v3_'||k||'_exec';log:='bito_v3_'||k||'_login';
   if not exists(select 1 from pg_auth_members m where m.roleid=ex::regrole and m.member=log::regrole and m.set_option and not m.inherit_option and not m.admin_option)
   or exists(select 1 from pg_auth_members m where (m.member in (log::regrole,ex::regrole) or m.roleid in (log::regrole,ex::regrole)) and not (m.member='postgres'::regrole or (m.member=log::regrole and m.roleid=ex::regrole)))
   then raise exception 'Unexpected role membership: %',k;end if;
   foreach candidate in array array[ex,log] loop
    if not exists(select 1 from pg_roles where rolname=candidate and not rolcanlogin and not rolinherit and not rolcreaterole and not rolcreatedb and not rolsuper and not rolbypassrls and not rolreplication) then raise exception 'Role boundary mismatch: %',candidate;end if;
    role_count:=role_count+1;
    for item in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='seller_v3_review' loop
     if has_function_privilege(candidate,item.oid,'EXECUTE') is distinct from exists(select 1 from jsonb_to_recordset(expected) a(role text,signature text) where a.role=candidate and to_regprocedure(a.signature)=item.oid) then raise exception 'Function boundary mismatch: %, %',candidate,item.oid::regprocedure;end if;
     checks:=checks+1;
    end loop;
    if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('seller_v3_review','public','bito_portal_private','auth','storage') and c.relkind in ('r','p','v','m','f') and (has_table_privilege(candidate,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_any_column_privilege(candidate,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) then raise exception 'Unexpected direct data access: %',candidate;end if;
   end loop;
  end loop;
  if checks<>504 or role_count<>8 or jsonb_array_length(expected)<>36 or seller_v3_review.pilot_open() or seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq','seller') or seller_v3_review.runtime_connection_check('omdxaxicsolspjzbsjfb','admin') or seller_v3_review.runtime_connection_check(null,null)
  or exists(select 1 from pg_roles r where not r.rolsuper and r.rolname not in ('postgres',owner_role) and r.rolname not like 'bito_v3_%_exec' and has_function_privilege(r.oid,'seller_v3_review.runtime_connection_check(text,text)'::regprocedure,'EXECUTE')) then raise exception 'Gate or permission invariant failed';end if;
  if mode='rollback' then raise exception using errcode='PZ005',message='Intentional connection foundation rollback';end if;
  result_status:='SEALED_INSTALLED';
 exception when sqlstate 'PZ005' then result_status:='PASS_ROLLED_BACK';
 end;
 select md5(string_agg(x,'|' order by x)) into after_acl from (
 select 'c:'||c.oid||':'||coalesce(c.relacl::text,'') x from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','auth','storage')
 union all select 'a:'||a.attrelid||':'||a.attnum||':'||coalesce(a.attacl::text,'') from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','auth','storage') and a.attnum>0
 union all select 'p:'||p.oid||':'||coalesce(p.proacl::text,'') from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','bito_portal_private','auth','storage')
 union all select 'n:'||n.oid||':'||coalesce(n.nspacl::text,'') from pg_namespace n where n.nspname in ('public','bito_portal_private','auth','storage')
 union all select 'r:'||p.oid||':'||p.polroles::text||':'||coalesce(p.polqual::text,'')||':'||coalesce(p.polwithcheck::text,'') from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','auth','storage')
 ) a;
 if before_acl is distinct from after_acl or seller_v3_review.pilot_open()
 or (mode='rollback' and (exists(select 1 from pg_roles where rolname like 'bito_v3_%') or to_regprocedure('seller_v3_review.runtime_connection_check(text,text)') is not null))
 then raise exception 'Postcondition failed';end if;
 perform set_config('bito.v3_connection_result',jsonb_build_object('status',result_status,'roles',role_count,'checks',checks,'business_grants',32,'gate_grants',4,'acl_match',true,'runtime',false)::text,true);
end $connection$;
select current_setting('bito.v3_connection_result',true) result;
