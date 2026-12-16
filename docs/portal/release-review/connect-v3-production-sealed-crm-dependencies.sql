-- PRODUCTION SEALED CRM DEPENDENCIES. Rollback by default. No existing row changes.
-- Exact reviewed 175 column/operation pairs. All owner-specific row policies
-- remain literal false, including restrictive guards against existing PUBLIC policies.
-- Operational row predicates and activation are separate releases.
do $owner_acl$
declare
 mode constant text:=coalesce(nullif(current_setting('bito.v3_acl_mode',true),''),'rollback');
 owner_name constant text:='bito_connect_v3_closed_owner';
 allowed constant jsonb:=(select jsonb_agg(jsonb_build_object('t',t,'c',c,'op',op)) from (values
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
 ) v(t,c,op));
 helpers constant jsonb:='{"bito_portal_private.crm_media_source(uuid,text,uuid)":"c98a7ac695641bb330a8b9818902a00a","bito_portal_private.crm_object_available(uuid)":"2a2f0d763754965bd4f99c6cbd886b2f","bito_portal_private.exclusive_release_active(uuid,integer)":"390cbba202c98201318dd1e68405524b","bito_portal_private.prepared_media_source_current(uuid,uuid,bytea)":"54517030a8c5f2ac2d6d24a48d710892"}';
 item record; target oid; baseline text; after_acl text; checks int:=0; policies int:=0; denied_reads int:=0; visible boolean; status text;
begin
 if mode not in ('rollback','install') or current_user<>'postgres' or session_user<>'postgres'
 or current_setting('bito.v3_target_project',true) is distinct from 'vyjocdlwfxrblusfngfq'
 or not exists(select 1 from seller_v3_review.pilot_control where singleton and staging_ref='vyjocdlwfxrblusfngfq' and external_issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1' and not runtime_enabled)
 or not exists(select 1 from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass and conname='seller_v3_sealed_runtime' and convalidated)
 or not (select count(*)=1 and bool_and(enabled=false and external_issuer is null) from bito_portal_private.settings)
 or (select count(*) from pg_roles where rolname like 'bito_v3_%')<>8
 or exists(select 1 from pg_roles where rolname like 'bito_v3_%' and rolcanlogin)
 or not exists(select 1 from pg_roles where rolname=owner_name and not rolcanlogin and not rolbypassrls and not rolsuper and not rolcreaterole)
 or exists(select 1 from pg_policy where polname like 'bito_v3_sealed_%')
 or exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','auth','storage') and c.relkind in ('r','p','v','m','f') and (has_table_privilege(owner_name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_any_column_privilege(owner_name,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
 then raise exception 'Sealed production ACL prerequisite failed';end if;
 for item in select a.t,a.c,a.op from jsonb_to_recordset(allowed) a(t text,c text,op text) loop
  target:=to_regclass(item.t);
  if target is null or not exists(select 1 from pg_class where oid=target and relrowsecurity) or not exists(select 1 from pg_attribute where attrelid=target and attname=item.c and attnum>0 and not attisdropped) then raise exception 'Missing protected dependency: %.%',item.t,item.c;end if;
 end loop;
 baseline:=(select md5(string_agg(x,'|' order by x)) from (
 select 'table:'||c.oid||':'||c.relrowsecurity||':'||c.relforcerowsecurity x from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','auth','storage')
 union all select 'table_acl:'||c.oid||':'||a.grantor||':'||a.grantee||':'||a.privilege_type||':'||a.is_grantable from pg_class c join pg_namespace n on n.oid=c.relnamespace cross join lateral aclexplode(coalesce(c.relacl,acldefault(case when c.relkind='S' then 'S'::"char" else 'r'::"char" end,c.relowner))) a where n.nspname in ('public','bito_portal_private','auth','storage') and c.relkind in ('r','p','v','m','f','S') and a.grantee<>owner_name::regrole
 union all select 'column_acl:'||a.attrelid||':'||a.attnum||':'||g.grantor||':'||g.grantee||':'||g.privilege_type||':'||g.is_grantable from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace cross join lateral aclexplode(a.attacl) g where n.nspname in ('public','bito_portal_private','auth','storage') and a.attnum>0 and g.grantee<>owner_name::regrole
 union all select 'fn_acl:'||p.oid||':'||a.grantor||':'||a.grantee||':'||a.privilege_type||':'||a.is_grantable from pg_proc p join pg_namespace n on n.oid=p.pronamespace cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where n.nspname in ('public','bito_portal_private','auth','storage') and a.grantee<>owner_name::regrole
 union all select 'schema_acl:'||n.oid||':'||a.grantor||':'||a.grantee||':'||a.privilege_type||':'||a.is_grantable from pg_namespace n cross join lateral aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a where n.nspname in ('public','bito_portal_private','auth','storage') and a.grantee<>owner_name::regrole
 union all select 'policy:'||p.oid||':'||p.polroles::text||':'||p.polcmd::text||':'||p.polpermissive||':'||coalesce(p.polqual::text,'')||':'||coalesce(p.polwithcheck::text,'') from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','auth','storage') and not (p.polname like 'bito_v3_sealed_%' and p.polroles=array[owner_name::regrole::oid])
 ) s);
 begin
  execute format('grant usage on schema public,bito_portal_private to %I',owner_name);
  for item in select a.t,a.op,string_agg(format('%I',a.c),',' order by a.c) cols from jsonb_to_recordset(allowed) a(t text,c text,op text) group by a.t,a.op loop
   execute format('grant %s (%s) on table %s to %I',item.op,item.cols,to_regclass(item.t),owner_name);
  end loop;
  for item in select key,value from jsonb_each_text(helpers) loop
   target:=to_regprocedure(item.key);
   if target is null or not exists(select 1 from pg_proc where oid=target and not prosecdef and md5(pg_get_functiondef(oid))=item.value) then raise exception 'Helper differs from reviewed production definition: %',item.key;end if;
   execute format('grant execute on function %s to %I',target::regprocedure,owner_name);
  end loop;
  for item in select distinct a.t,a.op from jsonb_to_recordset(allowed) a(t text,c text,op text) loop
   execute format('create policy bito_v3_sealed_allow_%s on %s as permissive for %s to %I %s',lower(item.op),to_regclass(item.t),item.op,owner_name,case item.op when 'INSERT' then 'with check (false)' when 'UPDATE' then 'using (false) with check (false)' else 'using (false)' end);
   execute format('create policy bito_v3_sealed_guard_%s on %s as restrictive for %s to %I %s',lower(item.op),to_regclass(item.t),item.op,owner_name,case item.op when 'INSERT' then 'with check (false)' when 'UPDATE' then 'using (false) with check (false)' else 'using (false)' end);
   policies:=policies+2;
  end loop;
  for item in select c.oid,a.attnum,a.attname,op.name from pg_class c join pg_namespace n on n.oid=c.relnamespace join pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped cross join (values('SELECT'),('INSERT'),('UPDATE'),('REFERENCES')) op(name) where n.nspname in ('public','bito_portal_private','auth','storage') and c.relkind in ('r','p','v','m','f') loop
   if has_column_privilege(owner_name,item.oid,item.attnum,item.name) is distinct from exists(select 1 from jsonb_to_recordset(allowed) a(t text,c text,op text) where to_regclass(a.t)=item.oid and a.c=item.attname and a.op=item.name) then raise exception 'Column ACL mismatch: %.% %',item.oid::regclass,item.attname,item.name;end if;
   checks:=checks+1;
  end loop;
  if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','auth','storage') and c.relkind in ('r','p','v','m','f') and has_table_privilege(owner_name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')) then raise exception 'Unexpected table-level grant';end if;
  execute format('set local role %I',owner_name);
  if current_user<>owner_name or seller_v3_review.pilot_open() then raise exception 'Incorrect test identity/runtime';end if;
  for item in select a.t,min(a.c) col from jsonb_to_recordset(allowed) a(t text,c text,op text) where a.op='SELECT' group by a.t loop
   execute format('select exists(select %I from %s)',item.col,item.t) into visible;
   if visible then raise exception 'Sealed row visibility: %',item.t;end if;
   denied_reads:=denied_reads+1;
  end loop;
  reset role;
  if current_user<>'postgres' or denied_reads<>19 or policies<>50 or jsonb_array_length(allowed)<>175 or seller_v3_review.pilot_open() then raise exception 'Incomplete sealed check';end if;
  after_acl:=(select md5(string_agg(x,'|' order by x)) from (
 select 'table:'||c.oid||':'||c.relrowsecurity||':'||c.relforcerowsecurity x from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','auth','storage')
 union all select 'table_acl:'||c.oid||':'||a.grantor||':'||a.grantee||':'||a.privilege_type||':'||a.is_grantable from pg_class c join pg_namespace n on n.oid=c.relnamespace cross join lateral aclexplode(coalesce(c.relacl,acldefault(case when c.relkind='S' then 'S'::"char" else 'r'::"char" end,c.relowner))) a where n.nspname in ('public','bito_portal_private','auth','storage') and c.relkind in ('r','p','v','m','f','S') and a.grantee<>owner_name::regrole
 union all select 'column_acl:'||a.attrelid||':'||a.attnum||':'||g.grantor||':'||g.grantee||':'||g.privilege_type||':'||g.is_grantable from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace cross join lateral aclexplode(a.attacl) g where n.nspname in ('public','bito_portal_private','auth','storage') and a.attnum>0 and g.grantee<>owner_name::regrole
 union all select 'fn_acl:'||p.oid||':'||a.grantor||':'||a.grantee||':'||a.privilege_type||':'||a.is_grantable from pg_proc p join pg_namespace n on n.oid=p.pronamespace cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where n.nspname in ('public','bito_portal_private','auth','storage') and a.grantee<>owner_name::regrole
 union all select 'schema_acl:'||n.oid||':'||a.grantor||':'||a.grantee||':'||a.privilege_type||':'||a.is_grantable from pg_namespace n cross join lateral aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a where n.nspname in ('public','bito_portal_private','auth','storage') and a.grantee<>owner_name::regrole
 union all select 'policy:'||p.oid||':'||p.polroles::text||':'||p.polcmd::text||':'||p.polpermissive||':'||coalesce(p.polqual::text,'')||':'||coalesce(p.polwithcheck::text,'') from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','auth','storage') and not (p.polname like 'bito_v3_sealed_%' and p.polroles=array[owner_name::regrole::oid])
 ) s);
  if baseline is distinct from after_acl then raise exception 'Existing permissions/policies changed';end if;
  if mode='rollback' then raise exception using errcode='PZ013',message='Intentional production ACL rollback';end if;
  status:='SEALED_INSTALLED';
 exception when sqlstate 'PZ013' then status:='PASS_ROLLED_BACK';
 end;
 after_acl:=(select md5(string_agg(x,'|' order by x)) from (
 select 'table:'||c.oid||':'||c.relrowsecurity||':'||c.relforcerowsecurity x from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','auth','storage')
 union all select 'table_acl:'||c.oid||':'||a.grantor||':'||a.grantee||':'||a.privilege_type||':'||a.is_grantable from pg_class c join pg_namespace n on n.oid=c.relnamespace cross join lateral aclexplode(coalesce(c.relacl,acldefault(case when c.relkind='S' then 'S'::"char" else 'r'::"char" end,c.relowner))) a where n.nspname in ('public','bito_portal_private','auth','storage') and c.relkind in ('r','p','v','m','f','S') and a.grantee<>owner_name::regrole
 union all select 'column_acl:'||a.attrelid||':'||a.attnum||':'||g.grantor||':'||g.grantee||':'||g.privilege_type||':'||g.is_grantable from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace cross join lateral aclexplode(a.attacl) g where n.nspname in ('public','bito_portal_private','auth','storage') and a.attnum>0 and g.grantee<>owner_name::regrole
 union all select 'fn_acl:'||p.oid||':'||a.grantor||':'||a.grantee||':'||a.privilege_type||':'||a.is_grantable from pg_proc p join pg_namespace n on n.oid=p.pronamespace cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where n.nspname in ('public','bito_portal_private','auth','storage') and a.grantee<>owner_name::regrole
 union all select 'schema_acl:'||n.oid||':'||a.grantor||':'||a.grantee||':'||a.privilege_type||':'||a.is_grantable from pg_namespace n cross join lateral aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a where n.nspname in ('public','bito_portal_private','auth','storage') and a.grantee<>owner_name::regrole
 union all select 'policy:'||p.oid||':'||p.polroles::text||':'||p.polcmd::text||':'||p.polpermissive||':'||coalesce(p.polqual::text,'')||':'||coalesce(p.polwithcheck::text,'') from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','auth','storage') and not (p.polname like 'bito_v3_sealed_%' and p.polroles=array[owner_name::regrole::oid])
 ) s);
 if baseline is distinct from after_acl or seller_v3_review.pilot_open() then raise exception 'Postcondition failed';end if;
 if mode='rollback' and (exists(select 1 from pg_policy where polname like 'bito_v3_sealed_%') or exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','auth','storage') and c.relkind in ('r','p','v','m','f') and has_any_column_privilege(owner_name,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) then raise exception 'Rollback incomplete';end if;
 perform set_config('bito.v3_acl_result',jsonb_build_object('status',status,'columns',175,'column_checks',checks,'policies',policies,'denied_reads',denied_reads,'helpers',4,'existing_acl_match',true,'fingerprint',after_acl,'runtime',false)::text,true);
end $owner_acl$;
select current_setting('bito.v3_acl_result',true) result;
