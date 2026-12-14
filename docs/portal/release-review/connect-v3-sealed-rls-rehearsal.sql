-- Structural rollback-only sealed RLS/ACL rehearsal; never an operational policy package.
-- Source c9aa5641fd63ba33ec83bfcc02386b95d3ed795f; nullable time + exact equivalent production CHECK verified from catalog, no production write.
-- Pinned V3 closed SQL source: ddebb3b4c52f176507fe4802eff19ecaee41f858.
-- Verify non-default branch omdxaxicsolspjzbsjfb separately before running.
-- No data reads from existing tables, no writes, no new policies, no runtime/login changes.
do $owner_acl$
declare
  owner_name constant text := 'bito_connect_v3_closed_owner';
  allowed constant jsonb := (select jsonb_agg(jsonb_build_object('t',t,'c',c,'op',op)) from (values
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
  helper_names constant text[] := array['bito_portal_private.exclusive_release_active(uuid,integer)','bito_portal_private.prepared_media_source_current(uuid,uuid,bytea)','bito_portal_private.crm_object_available(uuid)','bito_portal_private.crm_media_source(uuid,text,uuid)'];
  item record; fn text; target oid; checks int := 0;
  baseline text; after_rollback text; policy_checks int := 0; read_checks int := 0; update_checks int := 0; denied_insert int := 0; affected bigint; visible boolean;
begin
  if current_user<>'postgres' or session_user<>'postgres'
    or not exists(select 1 from seller_v3_review.pilot_control where singleton and staging_ref='omdxaxicsolspjzbsjfb' and not runtime_enabled)
    or not exists(select 1 from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass and conname='seller_v3_sealed_runtime' and convalidated)
    or exists(select 1 from pg_roles where rolname in ('bito_v3_seller_exec','bito_v3_admin_exec','bito_v3_scan_exec','bito_v3_transfer_exec'))
    or not exists(select 1 from pg_roles where rolname=owner_name and not rolcanlogin and not rolbypassrls and not rolsuper)
    then raise exception 'Sealed staging prerequisite failed';end if;
  -- Temporary schema compatibility correction: production catalog verified read-only.
  -- No permanent staging schema change; the outer subtransaction is always rolled back.
  if exists(select 1 from pg_attribute where attrelid='public.biedingen'::regclass and attname='geldig_tot_tijd' and attnum>0 and not attisdropped)
    or exists(select 1 from pg_constraint where conrelid='public.biedingen'::regclass and conname='bieding_deadline_time_requires_date') then
    raise exception 'Unexpected existing deadline column or constraint';
  end if;
  begin
    alter table public.biedingen add column geldig_tot_tijd time without time zone;
    alter table public.biedingen add constraint bieding_deadline_time_requires_date check (
      geldig_tot_tijd is null or (geldig_tot is not null and isfinite(geldig_tot) and geldig_tot_tijd < '24:00:00'::time without time zone
      and (((geldig_tot+geldig_tot_tijd) at time zone 'Europe/Amsterdam') at time zone 'Europe/Amsterdam')=(geldig_tot+geldig_tot_tijd))
    );
  -- Validate every named column and RLS before any grants.
  for item in select a.t,a.c,a.op from jsonb_to_recordset(allowed) a(t text,c text,op text) loop
    target:=to_regclass(item.t);
    if target is null or not exists(select 1 from pg_class where oid=target and relrowsecurity)
      or not exists(select 1 from pg_attribute where attrelid=target and attname=item.c and attnum>0 and not attisdropped)
      then raise exception 'Missing RLS relation or column: %.%',item.t,item.c;end if;
  end loop;
  -- Fingerprint existing table, column, function and schema ACLs/policies; metadata only.
  select md5(string_agg(x,'|' order by x)) into baseline from (
    select 'c:'||c.oid||':'||coalesce(c.relacl::text,'') x from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','seller_v3_review','auth','storage')
    union all select 'a:'||a.attrelid||':'||a.attnum||':'||coalesce(a.attacl::text,'') from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','seller_v3_review','auth','storage') and a.attnum>0
    union all select 'p:'||p.oid||':'||coalesce(p.proacl::text,'') from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','bito_portal_private','seller_v3_review','auth','storage')
    union all select 'n:'||n.oid||':'||coalesce(n.nspacl::text,'') from pg_namespace n where n.nspname in ('public','bito_portal_private','seller_v3_review','auth','storage')
    union all select 'r:'||p.oid||':'||p.polroles::text||':'||coalesce(p.polqual::text,'')||':'||coalesce(p.polwithcheck::text,'') from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','seller_v3_review','auth','storage')
  ) a;
  if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','auth','storage') and c.relkind in ('r','p','v','m','f') and (has_table_privilege(owner_name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_any_column_privilege(owner_name,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) then raise exception 'Owner already has direct data access'; end if;
  begin
    execute format('grant usage on schema public,bito_portal_private to %I',owner_name);
    for item in select a.t,a.op,string_agg(format('%I',a.c),',' order by a.c) cols from jsonb_to_recordset(allowed) a(t text,c text,op text) group by a.t,a.op loop
      execute format('grant %s (%s) on table %s to %I',item.op,item.cols,to_regclass(item.t),owner_name);
    end loop;
    foreach fn in array helper_names loop
      target:=to_regprocedure(fn);
      if target is null or exists(select 1 from pg_proc where oid=target and prosecdef) then raise exception 'Unexpected helper security context: %',fn;end if;
      execute format('grant execute on function %s to %I',target::regprocedure,owner_name);
      if not has_function_privilege(owner_name,target,'EXECUTE') then raise exception 'Missing helper grant';end if;
    end loop;
    -- Test both permissive and restrictive policies: even pre-existing PUBLIC policies
    -- cannot bypass the sealed runtime gate for this non-login owner.
    for item in select distinct a.t,a.op from jsonb_to_recordset(allowed) a(t text,c text,op text) loop
      -- This rehearsal deliberately uses false, not an activatable broad policy.
      -- Operational row predicates must be separately reviewed and tested.
      execute format('create policy bito_v3_rehearsal_allow_%s on %s as permissive for %s to %I %s',lower(item.op),to_regclass(item.t),item.op,owner_name,
       case item.op when 'INSERT' then 'with check (false)' when 'UPDATE' then 'using (false) with check (false)' else 'using (false)' end);
      execute format('create policy bito_v3_rehearsal_guard_%s on %s as restrictive for %s to %I %s',lower(item.op),to_regclass(item.t),item.op,owner_name,
       case item.op when 'INSERT' then 'with check (false)' when 'UPDATE' then 'using (false) with check (false)' else 'using (false)' end);
      policy_checks:=policy_checks+2;
    end loop;
    if policy_checks<>50 then raise exception 'Unexpected policy inventory: %',policy_checks;end if;
    execute format('set local role %I',owner_name);
    if current_user<>owner_name or seller_v3_review.pilot_open() then raise exception 'Incorrect test identity/runtime';end if;
    -- The SELECT probes return only booleans. No original CRM rows are returned.
    for item in select a.t,min(a.c) col from jsonb_to_recordset(allowed) a(t text,c text,op text) where a.op='SELECT' group by a.t loop
      execute format('select exists(select %I from %s)',item.col,item.t) into visible;
      if visible then raise exception 'Sealed row visibility: %',item.t;end if;
      read_checks:=read_checks+1;
    end loop;
    -- No existing row is changed, even if an old notification exists.
    update public.notification_events set resolved_at=clock_timestamp(),updated_at=clock_timestamp()
      where event_type in ('connect_seller_reply_due','connect_seller_intake_due');
    get diagnostics affected=row_count;
    if affected<>0 then raise exception 'Sealed notification update allowed';end if;
    update_checks:=1;
    -- Synthetic only. A 42501 from RLS (not a missing SQL privilege) is required.
    begin
      insert into public.notification_events(user_id,event_type,source_type,source_id,occurrence_key,title,body,priority,href,metadata)
      values('00000000-0000-4000-8000-000000000001','connect_seller_intake_due','connect_seller_intake','00000000-0000-4000-8000-000000000002','connect_seller_intake_due:00000000-0000-4000-8000-000000000002','synthetic rehearsal','synthetic rehearsal','normaal','/connect/instellingen', '{"in_app_only":true}'::jsonb);
      raise exception 'Sealed insert unexpectedly succeeded';
    exception when insufficient_privilege then
      if sqlerrm not like '%row-level security%' then raise exception 'Expected RLS rejection, got %',sqlerrm;end if;
      denied_insert:=1;
    end;
    reset role;
    if current_user<>'postgres' or read_checks<>19 or update_checks<>1 or denied_insert<>1 then raise exception 'Incomplete sealed test';end if;
    -- Whole-column privileges must not extend beyond the exact candidate map.
    for item in select c.oid, a.attnum,a.attname,op.name from pg_class c join pg_namespace n on n.oid=c.relnamespace join pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped cross join (values('SELECT'),('INSERT'),('UPDATE'),('REFERENCES')) op(name) where n.nspname in ('public','bito_portal_private','auth','storage') and c.relkind in ('r','p','v','m','f') loop
      if has_column_privilege(owner_name,item.oid,item.attnum,item.name) is distinct from exists(select 1 from jsonb_to_recordset(allowed) a(t text,c text,op text) where to_regclass(a.t)=item.oid and a.c=item.attname and a.op=item.name) then
        raise exception 'Column ACL mismatch: %.% %',item.oid::regclass,item.attname,item.name;
      end if;
      checks:=checks+1;
    end loop;
    if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','auth','storage') and c.relkind in ('r','p','v','m','f') and has_table_privilege(owner_name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')) then raise exception 'Unexpected table-level grant';end if;
    if seller_v3_review.pilot_open() then raise exception 'Runtime opened';end if;
    raise exception using errcode='PZ003',message='Intentional owner ACL rollback';
  exception when sqlstate 'PZ003' then null;
  end;
  select md5(string_agg(x,'|' order by x)) into after_rollback from (
    select 'c:'||c.oid||':'||coalesce(c.relacl::text,'') x from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','seller_v3_review','auth','storage')
    union all select 'a:'||a.attrelid||':'||a.attnum||':'||coalesce(a.attacl::text,'') from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','seller_v3_review','auth','storage') and a.attnum>0
    union all select 'p:'||p.oid||':'||coalesce(p.proacl::text,'') from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','bito_portal_private','seller_v3_review','auth','storage')
    union all select 'n:'||n.oid||':'||coalesce(n.nspacl::text,'') from pg_namespace n where n.nspname in ('public','bito_portal_private','seller_v3_review','auth','storage')
    union all select 'r:'||p.oid||':'||p.polroles::text||':'||coalesce(p.polqual::text,'')||':'||coalesce(p.polwithcheck::text,'') from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bito_portal_private','seller_v3_review','auth','storage')
  ) a;
  if baseline is distinct from after_rollback or seller_v3_review.pilot_open() then raise exception 'Rollback fingerprint mismatch';end if;
    raise exception using errcode='PZ004',message='Intentional deadline compatibility rollback';
  exception when sqlstate 'PZ004' then null;
  end;
  if exists(select 1 from pg_attribute where attrelid='public.biedingen'::regclass and attname='geldig_tot_tijd' and attnum>0 and not attisdropped)
    or exists(select 1 from pg_constraint where conrelid='public.biedingen'::regclass and conname='bieding_deadline_time_requires_date') then
    raise exception 'Temporary deadline compatibility correction remained';
  end if;
  perform set_config('bito.v3_owner_acl_result',jsonb_build_object('status','PASS_ROLLED_BACK','candidate_columns',jsonb_array_length(allowed),'column_checks',checks,'helpers',array_length(helper_names,1),'fingerprint_match',true,'deadline_compatibility_rolled_back',true,'temporary_policies',policy_checks,'sealed_read_checks',read_checks,'sealed_update_checks',update_checks,'sealed_insert_denials',denied_insert)::text,true);
end $owner_acl$;
select current_setting('bito.v3_owner_acl_result',true) result;
