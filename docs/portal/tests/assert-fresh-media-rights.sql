-- Disposable only. Media bytes are synthetic and storage is not contacted.
create role portal_ci_fresh_media_executor nologin noinherit nobypassrls;
create role portal_ci_fresh_media_ingress nologin noinherit nobypassrls;
grant usage on schema public,bito_portal_private to portal_ci_fresh_media_executor;
grant usage on schema bito_portal_private to portal_ci_fresh_media_ingress;
grant select(user_id,role) on public.user_roles to portal_ci_fresh_media_executor;
grant select on bito_portal_private.publications,bito_portal_private.prepared_media,bito_portal_private.prepared_media_source_bindings to portal_ci_fresh_media_executor;
grant update(id) on bito_portal_private.publications to portal_ci_fresh_media_executor;
grant select(id,object_id,storage_path,is_plattegrond,bestandsgrootte_bytes,updated_at) on public.object_fotos to portal_ci_fresh_media_executor;
grant select(id,object_id,storage_path,documenttype,bestandsgrootte_bytes,created_at,vertrouwelijk,mime_type,bestandsnaam) on public.object_documenten to portal_ci_fresh_media_executor;
grant insert(object_id,bron,bron_id,media_type,mime,data),update(active) on bito_portal_private.prepared_media to portal_ci_fresh_media_executor;
grant insert(asset_id,source_path,source_kind,source_bytes,source_version,prepared_digest) on bito_portal_private.prepared_media_source_bindings to portal_ci_fresh_media_executor;
do $policies$
declare t text;
begin
 foreach t in array array['publications','prepared_media','prepared_media_source_bindings'] loop
  execute format('create policy fresh_media_read on bito_portal_private.%I for select to portal_ci_fresh_media_executor using(true)',t);
 end loop;
 foreach t in array array['object_fotos','object_documenten'] loop
  execute format('create policy fresh_media_source on public.%I for select to portal_ci_fresh_media_executor using(true)',t);
 end loop;
 foreach t in array array['prepared_media','prepared_media_source_bindings'] loop
  execute format('create policy fresh_media_insert on bito_portal_private.%I for insert to portal_ci_fresh_media_executor with check(true)',t);
 end loop;
end $policies$;
create policy fresh_media_lock on bito_portal_private.publications for update to portal_ci_fresh_media_executor using(true) with check(false);
create policy fresh_media_retire on bito_portal_private.prepared_media for update to portal_ci_fresh_media_executor using(active) with check(not active);
grant execute on function bito_portal_private.crm_media_source(uuid,text,uuid),bito_portal_private.prepared_media_source_current(uuid,uuid,bytea) to portal_ci_fresh_media_executor;
grant create on schema bito_portal_private to portal_ci_fresh_media_executor;
alter function bito_portal_private.runtime_media_source(uuid,uuid,integer,text,uuid) owner to portal_ci_fresh_media_executor;
alter function bito_portal_private.runtime_media_source(uuid,uuid,integer,text,uuid) security definer;
alter function bito_portal_private.runtime_store_prepared_media(uuid,uuid,integer,text,uuid,jsonb,text,bytea) owner to portal_ci_fresh_media_executor;
alter function bito_portal_private.runtime_store_prepared_media(uuid,uuid,integer,text,uuid,jsonb,text,bytea) security definer;
revoke create on schema bito_portal_private from portal_ci_fresh_media_executor;
grant execute on function bito_portal_private.runtime_media_source(uuid,uuid,integer,text,uuid),bito_portal_private.runtime_store_prepared_media(uuid,uuid,integer,text,uuid,jsonb,text,bytea) to portal_ci_fresh_media_ingress;
-- Media selection is a separate internal action, without raw artifact write permission.
grant insert,delete on bito_portal_private.media_drafts to portal_ci_fresh_publication_executor;
grant update(media_voorselectie) on bito_portal_private.publication_drafts to portal_ci_fresh_publication_executor;
create policy fresh_publication_media_insert on bito_portal_private.media_drafts for insert to portal_ci_fresh_publication_executor with check(true);
create policy fresh_publication_media_delete on bito_portal_private.media_drafts for delete to portal_ci_fresh_publication_executor using(true);
grant create on schema bito_portal_private to portal_ci_fresh_publication_executor;
alter function bito_portal_private.runtime_save_media(uuid,uuid,integer,jsonb,boolean) owner to portal_ci_fresh_publication_executor;
alter function bito_portal_private.runtime_save_media(uuid,uuid,integer,jsonb,boolean) security definer;
alter function bito_portal_private.runtime_save_publication_bundle(uuid,uuid,integer,text,jsonb,jsonb,uuid[],uuid[],jsonb,boolean) owner to portal_ci_fresh_publication_executor;
alter function bito_portal_private.runtime_save_publication_bundle(uuid,uuid,integer,text,jsonb,jsonb,uuid[],uuid[],jsonb,boolean) security definer;
revoke create on schema bito_portal_private from portal_ci_fresh_publication_executor;
grant execute on function bito_portal_private.runtime_save_media(uuid,uuid,integer,jsonb,boolean),bito_portal_private.runtime_save_publication_bundle(uuid,uuid,integer,text,jsonb,jsonb,uuid[],uuid[],jsonb,boolean) to portal_ci_fresh_internal_ingress;
-- Source fixture belongs only to the unpublished object, not the existing offer.
insert into public.object_fotos(id,label,object_id,storage_path,bestandsgrootte_bytes,updated_at)
 values('00000000-0000-4000-8000-000000000099','Synthetic media source','00000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000013/fotos/fixture.png',68,now());
set local role portal_ci_fresh_media_ingress;
do $store$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; p uuid:=current_setting('bito.fresh_config_publication')::uuid; src uuid:='00000000-0000-4000-8000-000000000099'; descriptor jsonb; a uuid; data bytea:=decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aY1sAAAAASUVORK5CYII=','base64');
begin
 descriptor:=bito_portal_private.runtime_media_source(actor,p,3,'foto',src);
 if descriptor->>'kind' is distinct from 'foto' or bito_portal_private.runtime_media_source(actor,p,2,'foto',src) is not null or bito_portal_private.runtime_media_source(actor,current_setting('bito.fresh_test_publication')::uuid,7,'foto',src) is not null then raise exception 'Media source scope failed';end if;
 begin
  perform bito_portal_private.runtime_store_prepared_media(actor,p,3,'foto',src,jsonb_set(descriptor,'{bytes}','999'),'image/png',data);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'media_source_denied' then raise;end if;end;
 begin
  perform bito_portal_private.runtime_store_prepared_media(actor,p,3,'foto',src,descriptor,'image/jpeg',data);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'invalid_prepared_media' then raise;end if;end;
 a:=bito_portal_private.runtime_store_prepared_media(actor,p,3,'foto',src,descriptor,'image/png',data);
 if a is null or a is distinct from bito_portal_private.runtime_store_prepared_media(actor,p,3,'foto',src,descriptor,'image/png',data) then raise exception 'Prepared media replay failed';end if;
 perform set_config('bito.fresh_prepared_asset',a::text,true);
 if has_table_privilege(current_user,'bito_portal_private.prepared_media','SELECT') or has_function_privilege(current_user,'bito_portal_private.runtime_save_media(uuid,uuid,integer,jsonb,boolean)','EXECUTE') then raise exception 'Media ingress bypass';end if;
end $store$;
reset role;
set local role portal_ci_fresh_internal_ingress;
do $selection$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; p uuid:=current_setting('bito.fresh_config_publication')::uuid; src uuid:='00000000-0000-4000-8000-000000000099'; items jsonb; result jsonb;
begin
 items:=jsonb_build_array(jsonb_build_object('bron','foto','bronId',src,'type','foto','titel','Synthetic cover','hoofdfoto',true));
 begin
  perform bito_portal_private.runtime_save_media(actor,p,3,items,false);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'invalid_media_selection' then raise;end if;end;
 result:=bito_portal_private.runtime_save_publication_bundle(actor,p,3,'besloten','{"titel":"Synthetic combined draft"}','{"rendementsbasisBevestigd":false}','{}','{}',items,true);
 if result->>'revision' is distinct from '6' then raise exception 'Atomic bundle revision failed';end if;
 if has_function_privilege(current_user,'bito_portal_private.runtime_media_source(uuid,uuid,integer,text,uuid)','EXECUTE') or has_function_privilege(current_user,'bito_portal_private.runtime_store_prepared_media(uuid,uuid,integer,text,uuid,jsonb,text,bytea)','EXECUTE') then raise exception 'Internal ingress gained storage access';end if;
end $selection$;
reset role;
update public.object_fotos set updated_at=updated_at+interval '1 second' where id='00000000-0000-4000-8000-000000000099';
set local role portal_ci_fresh_internal_ingress;
do $stale$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; p uuid:=current_setting('bito.fresh_config_publication')::uuid; items jsonb;
begin
 items:='[{"bron":"foto","bronId":"00000000-0000-4000-8000-000000000099","type":"foto","titel":"Synthetic cover","hoofdfoto":true}]';
 begin
  perform bito_portal_private.runtime_save_publication_bundle(actor,p,6,'besloten','{"titel":"Must roll back"}','{"rendementsbasisBevestigd":false}','{}','{}',items,true);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'media_source_denied' then raise;end if;end;
end $stale$;
-- A text-only draft is an explicit reviewed choice, not a bypass of a
-- stale or unprepared media selection. Rehearse without changing downstream fixtures.
do $no_media$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; p uuid:=current_setting('bito.fresh_config_publication')::uuid; result jsonb;
begin
 begin
  perform bito_portal_private.runtime_save_media(actor,p,6,'[]',false);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'invalid_media_selection' then raise;end if;end;
 begin
  perform bito_portal_private.runtime_save_media(actor,p,5,'[]',true);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'publication_revision_conflict' then raise;end if;end;
 begin
  result:=bito_portal_private.runtime_save_publication_bundle(actor,p,6,'besloten','{"titel":"Synthetic explicit text-only draft"}','{"rendementsbasisBevestigd":false}','{}','{}','[]',true);
  if result->>'revision' is distinct from '9' or result->>'status' is distinct from 'concept' then raise exception 'Explicit empty media selection failed';end if;
  -- Roll back the successful rehearsal to preserve the existing fixture.
  raise exception 'rehearsal_rollback';
 exception when raise_exception then if sqlerrm<>'rehearsal_rollback' then raise;end if;end;
end $no_media$;
reset role;
do $audit$
declare p uuid:=current_setting('bito.fresh_config_publication')::uuid; a uuid:=current_setting('bito.fresh_prepared_asset')::uuid;
begin
 if not exists(select 1 from bito_portal_private.publications where id=p and revision=6 and status='concept' and released_revision is null) or not exists(select 1 from bito_portal_private.publication_drafts where publication_id=p and inhoud->>'titel'='Synthetic combined draft') or not exists(select 1 from bito_portal_private.media_drafts where publication_id=p and asset_id=a and hoofdfoto) then raise exception 'Stale media bundle left partial changes';end if;
 if has_any_column_privilege('portal_ci_fresh_publication_executor','bito_portal_private.prepared_media','INSERT') or has_any_column_privilege('portal_ci_fresh_media_executor','bito_portal_private.publication_versions','INSERT') or has_function_privilege('portal_ci_fresh_ingress','bito_portal_private.runtime_media_source(uuid,uuid,integer,text,uuid)','EXECUTE') then raise exception 'Media worker crossed boundaries';end if;
end $audit$;
select 'PASS: fresh media preparation, source snapshot, reviewed atomic selection and stale source rollback' as result;
