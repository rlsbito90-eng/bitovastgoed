-- Direct invocation regression for installed inactive V3 execution roles.
-- Runs only in sealed non-default staging. Every call rolls back independently.
-- No actual credentials, login, auth rows, real account or data mutations.
do $probe$
declare
 item record; candidate text; target regprocedure; arg text; args text; typ text;
 fake constant text:='00000000-0000-4000-8000-000000000001';
 issuer constant text:='https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1';
 results jsonb:='[]'; no_data boolean; state text; msg text; kind text; pname text; baseline text; after_probe text; dep record; owner_role constant text:='bito_connect_v3_closed_owner';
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
  -- Temporary read-only grants and deny-all restrictive policies. No write grants.
  -- Existing RLS cannot disclose any rows to this owner during the test.
  grant usage on schema public,bito_portal_private to bito_connect_v3_closed_owner;
  for dep in select t,string_agg(format('%I',c),',' order by c) cols from (values
('public.user_roles','user_id','SELECT'),
('public.user_roles','role','SELECT'),
('public.relaties','id','SELECT'),
('public.relaties','soft_deleted_at','SELECT'),
('public.relaties','bedrijfsnaam','SELECT'),
('public.relaties','email','SELECT'),
('public.relaties','telefoon','SELECT'),
('public.relatie_contactpersonen','id','SELECT'),
('public.relatie_contactpersonen','relatie_id','SELECT'),
('public.relatie_contactpersonen','email','SELECT'),
('public.relatie_contactpersonen','naam','SELECT'),
('public.relatie_contactpersonen','telefoon','SELECT'),
('public.objecten','id','SELECT'),
('public.objecten','soft_deleted_at','SELECT'),
('public.objecten','is_archived','SELECT'),
('public.objecten','intern_vertrouwelijk','SELECT'),
('public.objecten','eigenaar_relatie_id','SELECT'),
('public.objecten','verkoper_relatie_id','SELECT'),
('public.objecten','aanbieder_relatie_id','SELECT'),
('public.objecten','objectnaam','SELECT'),
('public.objecten','postcode','SELECT'),
('public.objecten','adres','SELECT'),
('public.objecten','status','SELECT'),
('public.biedingen','id','SELECT'),
('public.biedingen','object_id','SELECT'),
('public.biedingen','bedrag','SELECT'),
('public.biedingen','status','SELECT'),
('public.biedingen','bod_karakter','SELECT'),
('public.biedingen','bieddatum','SELECT'),
('public.biedingen','geldig_tot','SELECT'),
('public.biedingen','geldig_tot_tijd','SELECT'),
('public.biedingen','gewenste_levering','SELECT'),
('public.biedingen','financieringsvoorbehoud','SELECT'),
('public.biedingen','dd_voorbehoud','SELECT'),
('public.biedingen','kosten_type','SELECT'),
('public.biedingen','extra_voorwaarden','SELECT'),
('public.biedingen','afhandeling_voorwaarden','SELECT'),
('public.biedingen','waarborgsom_bedrag','SELECT'),
('public.biedingen','waarborgsom_pct','SELECT'),
('public.biedingen','richting','SELECT'),
('public.biedingen','currency','SELECT'),
('public.notification_events','user_id','SELECT'),
('public.notification_events','event_type','SELECT'),
('public.notification_events','source_type','SELECT'),
('public.notification_events','source_id','SELECT'),
('public.notification_events','occurrence_key','SELECT'),
('public.notification_events','resolved_at','SELECT'),
('public.notification_preferences','user_id','SELECT'),
('public.notification_preferences','in_app_enabled','SELECT'),
('public.object_documenten','id','SELECT'),
('public.object_documenten','object_id','SELECT'),
('public.object_documenten','storage_path','SELECT'),
('public.object_documenten','documenttype','SELECT'),
('public.object_documenten','bestandsgrootte_bytes','SELECT'),
('public.object_documenten','created_at','SELECT'),
('public.object_documenten','vertrouwelijk','SELECT'),
('public.object_documenten','mime_type','SELECT'),
('public.object_documenten','bestandsnaam','SELECT'),
('public.object_fotos','id','SELECT'),
('public.object_fotos','object_id','SELECT'),
('public.object_fotos','storage_path','SELECT'),
('public.object_fotos','is_plattegrond','SELECT'),
('public.object_fotos','bestandsgrootte_bytes','SELECT'),
('public.object_fotos','updated_at','SELECT'),
('bito_portal_private.publications','id','SELECT'),
('bito_portal_private.publications','object_id','SELECT'),
('bito_portal_private.publications','released_revision','SELECT'),
('bito_portal_private.publications','status','SELECT'),
('bito_portal_private.publication_versions','publication_id','SELECT'),
('bito_portal_private.publication_versions','revision','SELECT'),
('bito_portal_private.publication_versions','toestemming_versie','SELECT'),
('bito_portal_private.publication_versions','titel','SELECT'),
('bito_portal_private.publication_versions','regio','SELECT'),
('bito_portal_private.publication_versions','vraagprijs','SELECT'),
('bito_portal_private.seller_permissions','id','SELECT'),
('bito_portal_private.seller_permissions','object_id','SELECT'),
('bito_portal_private.seller_permissions','party_id','SELECT'),
('bito_portal_private.seller_permissions','allow_images','SELECT'),
('bito_portal_private.seller_permissions','revoked_at','SELECT'),
('bito_portal_private.seller_permissions','expires_at','SELECT'),
('bito_portal_private.seller_permissions','channel','SELECT'),
('bito_portal_private.media_releases','id','SELECT'),
('bito_portal_private.media_releases','publication_id','SELECT'),
('bito_portal_private.media_releases','revision','SELECT'),
('bito_portal_private.media_releases','media_type','SELECT'),
('bito_portal_private.media_releases','asset_id','SELECT'),
('bito_portal_private.media_releases','digest','SELECT'),
('bito_portal_private.media_releases','position','SELECT'),
('bito_portal_private.media_releases','titel','SELECT'),
('bito_portal_private.media_releases','hoofdfoto','SELECT'),
('bito_portal_private.prepared_media','id','SELECT'),
('bito_portal_private.prepared_media','object_id','SELECT'),
('bito_portal_private.prepared_media','active','SELECT'),
('bito_portal_private.prepared_media','digest','SELECT'),
('bito_portal_private.prepared_media','media_type','SELECT'),
('bito_portal_private.prepared_media','mime','SELECT'),
('bito_portal_private.prepared_media','data','SELECT'),
('bito_portal_private.prepared_media','bron','SELECT'),
('bito_portal_private.prepared_media','bron_id','SELECT'),
('bito_portal_private.interest_events','publication_id','SELECT'),
('bito_portal_private.interest_events','revision','SELECT'),
('bito_portal_private.interest_events','kind','SELECT'),
('bito_portal_private.bid_receipts','id','SELECT'),
('bito_portal_private.bid_receipts','publication_id','SELECT'),
('bito_portal_private.bid_receipts','revision','SELECT'),
('bito_portal_private.bid_receipts','bid_id','SELECT'),
('bito_portal_private.bid_receipts','received_at','SELECT'),
('bito_portal_private.exclusive_release_pins','mandate_id','SELECT'),
('bito_portal_private.exclusive_release_pins','publication_id','SELECT'),
('bito_portal_private.exclusive_release_pins','revision','SELECT'),
('bito_portal_private.exclusive_mandates','id','SELECT'),
('bito_portal_private.exclusive_mandates','object_id','SELECT'),
('bito_portal_private.exclusive_mandates','permission_id','SELECT'),
('bito_portal_private.exclusive_mandates','party_id','SELECT'),
('bito_portal_private.exclusive_mandates','revoked_at','SELECT'),
('bito_portal_private.exclusive_mandates','first_release_at','SELECT'),
('bito_portal_private.exclusive_mandates','contract_start_at','SELECT'),
('bito_portal_private.exclusive_mandates','ends_at','SELECT'),
('bito_portal_private.prepared_media_source_bindings','asset_id','SELECT'),
('bito_portal_private.prepared_media_source_bindings','prepared_digest','SELECT'),
('bito_portal_private.prepared_media_source_bindings','source_kind','SELECT'),
('bito_portal_private.prepared_media_source_bindings','source_path','SELECT'),
('bito_portal_private.prepared_media_source_bindings','source_bytes','SELECT'),
('bito_portal_private.prepared_media_source_bindings','source_version','SELECT'),
('public.objecten','objectnaam','INSERT'),
('public.objecten','adres','INSERT'),
('public.objecten','postcode','INSERT'),
('public.objecten','plaats','INSERT'),
('public.objecten','type_vastgoed','INSERT'),
('public.objecten','status','INSERT'),
('public.objecten','aanbiedingswijze','INSERT'),
('public.objecten','anoniem','INSERT'),
('public.objecten','intern_vertrouwelijk','INSERT'),
('public.objecten','aanbieder_relatie_id','INSERT'),
('public.objecten','vraagprijs','INSERT'),
('public.objecten','huurinkomsten','INSERT'),
('public.objecten','oppervlakte','INSERT'),
('public.objecten','verhuurstatus','INSERT'),
('public.objecten','bron','INSERT'),
('public.objecten','interne_opmerkingen','INSERT'),
('public.objecten','aangemaakt_door','INSERT'),
('public.objecten','is_portefeuille','INSERT'),
('public.objecten','transformatiepotentie','INSERT'),
('public.relaties','bedrijfsnaam','INSERT'),
('public.relaties','email','INSERT'),
('public.relaties','telefoon','INSERT'),
('public.relaties','contactpersoon','INSERT'),
('public.relaties','bron_relatie','INSERT'),
('public.relaties','aangemaakt_door','INSERT'),
('public.relatie_contactpersonen','relatie_id','INSERT'),
('public.relatie_contactpersonen','naam','INSERT'),
('public.relatie_contactpersonen','email','INSERT'),
('public.relatie_contactpersonen','telefoon','INSERT'),
('public.relatie_contactpersonen','is_primair','INSERT'),
('public.notification_events','user_id','INSERT'),
('public.notification_events','event_type','INSERT'),
('public.notification_events','source_type','INSERT'),
('public.notification_events','source_id','INSERT'),
('public.notification_events','occurrence_key','INSERT'),
('public.notification_events','title','INSERT'),
('public.notification_events','body','INSERT'),
('public.notification_events','priority','INSERT'),
('public.notification_events','href','INSERT'),
('public.notification_events','metadata','INSERT'),
('public.object_documenten','object_id','INSERT'),
('public.object_documenten','documenttype','INSERT'),
('public.object_documenten','bestandsnaam','INSERT'),
('public.object_documenten','storage_path','INSERT'),
('public.object_documenten','bestandsgrootte_bytes','INSERT'),
('public.object_documenten','mime_type','INSERT'),
('public.object_documenten','vertrouwelijk','INSERT'),
('public.object_documenten','notities','INSERT'),
('public.object_documenten','geupload_door','INSERT'),
('public.notification_events','resolved_at','UPDATE'),
('public.notification_events','updated_at','UPDATE')
  ) v(t,c,op) where op='SELECT' group by t loop
   if not exists(select 1 from pg_class where oid=to_regclass(dep.t) and relrowsecurity) then raise exception 'Missing RLS dependency';end if;
   execute format('grant select (%s) on %s to %I',dep.cols,to_regclass(dep.t),owner_role);
   execute format('create policy bito_v3_direct_probe_deny on %s as restrictive for select to %I using (false)',to_regclass(dep.t),owner_role);
   execute format('create policy bito_v3_direct_probe_permit on %s as permissive for select to %I using (false)',to_regclass(dep.t),owner_role);
  end loop;
  grant execute on function bito_portal_private.exclusive_release_active(uuid,integer),bito_portal_private.prepared_media_source_current(uuid,uuid,bytea),bito_portal_private.crm_object_available(uuid),bito_portal_private.crm_media_source(uuid,text,uuid) to bito_connect_v3_closed_owner;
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
 if baseline is distinct from after_probe or exists(select 1 from pg_policy where polname in ('bito_v3_direct_probe_deny','bito_v3_direct_probe_permit')) or exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','auth','storage') and c.relkind in ('r','p','v','m','f') and (has_table_privilege(owner_role,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_any_column_privilege(owner_role,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) then raise exception 'Dependency rollback incomplete';end if;
 perform set_config('bito.v3_direct_result',results::text,true);
end $probe$;
select current_setting('bito.v3_direct_result',true) result;
