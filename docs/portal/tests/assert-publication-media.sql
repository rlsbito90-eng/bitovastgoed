\set ON_ERROR_STOP on
begin;
insert into public.objecten(id,label,portal_ci_beschikbaar,portal_ci_toestemming) values
 ('20000000-0000-4000-8000-000000000021','fixture 1',true,'00000000-0000-4000-8000-000000000088'),
 ('20000000-0000-4000-8000-000000000022','fixture 2',true,'00000000-0000-4000-8000-000000000088');
insert into bito_portal_private.prepared_media(object_id,bron,bron_id,media_type,mime,data) values
 ('20000000-0000-4000-8000-000000000021','foto','30000000-0000-4000-8000-000000000021','foto','image/jpeg',decode('ffd8ff010203','hex')),
 ('20000000-0000-4000-8000-000000000022','foto','30000000-0000-4000-8000-000000000022','foto','image/jpeg',decode('ffd8ff040506','hex'));
do $$ begin
 if has_table_privilege('portal_ci_offer_reader','bito_portal_private.prepared_media','SELECT') or has_function_privilege('portal_ci_offer_reader','bito_portal_private.runtime_save_media(uuid,uuid,integer,jsonb,boolean)','EXECUTE') or has_function_privilege('authenticated','bito_portal_private.runtime_media_bytes(text,text,uuid,integer,uuid)','EXECUTE') then raise exception 'Media boundary failed';end if;
end $$;
set local role portal_ci_publication_writer;
do $$
declare p uuid;
 admin constant uuid:='00000000-0000-4000-8000-000000000001';
 obj constant uuid:='20000000-0000-4000-8000-000000000021';
 consent constant uuid:='00000000-0000-4000-8000-000000000088';
 good constant jsonb:='[{"bron":"foto","bronId":"30000000-0000-4000-8000-000000000021","type":"foto","titel":"Gevel","hoofdfoto":true}]';
begin
 p:=(bito_portal_private.runtime_publication_command(admin,'aanmaken',null,obj,0)->>'id')::uuid;
 perform bito_portal_private.runtime_publication_command(admin,'opslaan',p,null,0,'besloten','{"titel":"Mediafixture","regio":"Testregio","vastgoedtype":"Testtype","samenvatting":"Testtekst"}',consent);
 begin
  perform bito_portal_private.runtime_save_media(admin,p,1,'[{"bron":"foto","bronId":"30000000-0000-4000-8000-000000000022","type":"foto","titel":"Wrong","hoofdfoto":true}]',true);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'media_source_denied' then raise;end if;end;
 if bito_portal_private.runtime_save_media(admin,p,1,good,true)<>2 then raise exception 'Save failed';end if;
 perform bito_portal_private.runtime_publication_command(admin,'publiceren',p,null,2);
 perform set_config('portal_ci.media_pub',p::text,true);
end $$;
reset role;
set local role portal_ci_offer_reader;
do $$
declare p uuid:=current_setting('portal_ci.media_pub')::uuid; m uuid; issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
begin
 select id into strict m from bito_portal_private.runtime_media_manifest(issuer,'http-approved',p,3);
 if not exists(select 1 from bito_portal_private.runtime_media_bytes(issuer,'http-approved',p,3,m) where data=decode('ffd8ff010203','hex')) then raise exception 'Media bytes missing';end if;
 if exists(select 1 from bito_portal_private.runtime_media_bytes(issuer,'http-pending',p,3,m)) or exists(select 1 from bito_portal_private.runtime_media_bytes(issuer,'http-approved',p,2,m)) or exists(select 1 from bito_portal_private.runtime_media_bytes(issuer,'http-approved',p,3,'30000000-0000-4000-8000-000000000022')) then raise exception 'Unauthorized file returned';end if;
 perform set_config('portal_ci.media_id',m::text,true);
end $$;
reset role;
update bito_portal_private.prepared_media set active=false where object_id='20000000-0000-4000-8000-000000000021';
set local role portal_ci_offer_reader;
do $$ begin
 if exists(select 1 from bito_portal_private.runtime_media_bytes('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved',current_setting('portal_ci.media_pub')::uuid,3,current_setting('portal_ci.media_id')::uuid)) then raise exception 'Withdrawn media returned';end if;
end $$;
reset role;
set local role portal_ci_publication_writer;
do $$
declare p uuid:=current_setting('portal_ci.media_pub')::uuid; admin constant uuid:='00000000-0000-4000-8000-000000000001';
begin
 perform bito_portal_private.runtime_publication_command(admin,'pauzeren',p,null,3);
 begin
  perform bito_portal_private.runtime_publication_command(admin,'publiceren',p,null,4);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'media_review_outdated' then raise;end if;end;
end $$;
reset role;
do $$ begin
 if not exists(select 1 from bito_portal_private.publications where id=current_setting('portal_ci.media_pub')::uuid and revision=4 and status='gepauzeerd') then raise exception 'Failed release not rolled back';end if;
 if (select count(*) from bito_portal_private.media_releases where publication_id=current_setting('portal_ci.media_pub')::uuid)<>1 then raise exception 'Release history changed';end if;
end $$;
rollback;
select 'PASS: reviewed media revision, object scope, current authorization, withdrawal and atomic release' as result;
