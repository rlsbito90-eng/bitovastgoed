\set ON_ERROR_STOP on
begin;
insert into public.objecten(id,label,status,intern_vertrouwelijk) values ('20000000-0000-4000-8000-000000000121','internal canary','beschikbaar',true),('20000000-0000-4000-8000-000000000122','other','onder_optie',true);
insert into public.relaties(id,label) values('30000000-0000-4000-8000-000000000121','fixture');
insert into public.relatie_contactpersonen(id,relatie_id,email) values('40000000-0000-4000-8000-000000000121','30000000-0000-4000-8000-000000000121','fixture@example.invalid');
insert into public.object_fotos(id,object_id,storage_path,bestandsgrootte_bytes) values
 ('50000000-0000-4000-8000-000000000121','20000000-0000-4000-8000-000000000121','20000000-0000-4000-8000-000000000121/fotos/photo.jpg',120),
 ('50000000-0000-4000-8000-000000000122','20000000-0000-4000-8000-000000000121','20000000-0000-4000-8000-000000000122/fotos/photo.jpg',120);
insert into public.object_documenten(id,object_id,storage_path,bestandsgrootte_bytes,documenttype,vertrouwelijk,mime_type,bestandsnaam) values
 ('60000000-0000-4000-8000-000000000121','20000000-0000-4000-8000-000000000121','20000000-0000-4000-8000-000000000121/documenten/plan.pdf',120,'plattegrond',false,'application/pdf','plan.pdf'),
 ('60000000-0000-4000-8000-000000000122','20000000-0000-4000-8000-000000000121','20000000-0000-4000-8000-000000000121/documenten/im.pdf',120,'informatiememorandum',false,'application/pdf','im.pdf'),
 ('60000000-0000-4000-8000-000000000123','20000000-0000-4000-8000-000000000121','20000000-0000-4000-8000-000000000121/documenten/secret.pdf',120,'anders',true,'application/pdf','secret.pdf');
do $$ begin
 if has_function_privilege('portal_ci_offer_reader','bito_portal_private.crm_media_source(uuid,text,uuid)','EXECUTE') or has_table_privilege('portal_ci_source_reader','public.object_fotos','SELECT') then raise exception 'Source boundary failed';end if;
end $$;
set local role portal_ci_source_reader;
do $$
declare o constant uuid:='20000000-0000-4000-8000-000000000121';r constant uuid:='30000000-0000-4000-8000-000000000121';c constant uuid:='40000000-0000-4000-8000-000000000121';
begin
 if not bito_portal_private.crm_object_available(o) or bito_portal_private.crm_object_available('20000000-0000-4000-8000-000000000122') then raise exception 'Object status failed';end if;
 if not bito_portal_private.crm_contact_current(r,c,'FIXTURE@example.invalid') or bito_portal_private.crm_contact_current(r,c,'other@example.invalid') then raise exception 'Contact matching failed';end if;
 if not exists(select 1 from bito_portal_private.crm_media_source(o,'foto','50000000-0000-4000-8000-000000000121') where kind='foto') then raise exception 'Valid source denied';end if;
 if exists(select 1 from bito_portal_private.crm_media_source(o,'foto','50000000-0000-4000-8000-000000000122')) or exists(select 1 from bito_portal_private.crm_media_source('20000000-0000-4000-8000-000000000122','foto','50000000-0000-4000-8000-000000000121')) then raise exception 'Cross object media';end if;
 if not exists(select 1 from bito_portal_private.crm_media_source(o,'document','60000000-0000-4000-8000-000000000121') where kind='plattegrond') or exists(select 1 from bito_portal_private.crm_media_source(o,'document','60000000-0000-4000-8000-000000000122')) or exists(select 1 from bito_portal_private.crm_media_source(o,'document','60000000-0000-4000-8000-000000000123')) then raise exception 'Document boundary';end if;
end $$;
reset role;
update public.objecten set is_archived=true where id='20000000-0000-4000-8000-000000000121';
update public.relaties set soft_deleted_at=now() where id='30000000-0000-4000-8000-000000000121';
set local role portal_ci_source_reader;
do $$ begin
 if bito_portal_private.crm_object_available('20000000-0000-4000-8000-000000000121') or bito_portal_private.crm_contact_current('30000000-0000-4000-8000-000000000121','40000000-0000-4000-8000-000000000121','fixture@example.invalid') then raise exception 'Revocation source failed';end if;
end $$;
reset role;
rollback;
select 'PASS: CRM-shaped source status, contact email, storage scope and document classification' as result;
