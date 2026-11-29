\set ON_ERROR_STOP on
begin;
insert into public.objecten(id,label,portal_ci_beschikbaar,portal_ci_toestemming) values('20000000-0000-4000-8000-000000000051','private label',true,'00000000-0000-4000-8000-000000000088');
insert into bito_portal_private.publications(id,object_id,revision) values('10000000-0000-4000-8000-000000000051','20000000-0000-4000-8000-000000000051',1);
insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,released_by) values('10000000-0000-4000-8000-000000000051',1,'besloten','00000000-0000-4000-8000-000000000088','Fixture','Testregio','Testtype','Testtekst','00000000-0000-4000-8000-000000000001');
update bito_portal_private.publications set status='gepubliceerd',released_revision=1 where id='10000000-0000-4000-8000-000000000051';
do $$ begin
 if has_function_privilege('portal_ci_offer_reader','bito_portal_private.runtime_store_brochure(uuid,integer,text,bytea)','EXECUTE') or has_table_privilege('portal_ci_brochure_generator','bito_portal_private.released_brochures','INSERT,UPDATE,SELECT') then raise exception 'Generation boundary failed';end if;
end $$;
set local role portal_ci_brochure_generator;
do $$
declare p constant uuid:='10000000-0000-4000-8000-000000000051'; input jsonb; fp text;
begin
 input:=bito_portal_private.runtime_brochure_input(p,1);fp:=input->>'fingerprint';
 if fp is null or length(fp)<>64 or input->'propositie'->>'titel'<>'Fixture' or input::text like '%private label%' then raise exception 'Invalid projection';end if;
 if bito_portal_private.runtime_store_brochure(p,1,repeat('0',64),convert_to('%PDF-fixture','UTF8')) then raise exception 'Wrong fingerprint accepted';end if;
 if not bito_portal_private.runtime_store_brochure(p,1,fp,convert_to('%PDF-fixture','UTF8')) then raise exception 'Store denied';end if;
 if bito_portal_private.runtime_store_brochure(p,1,fp,convert_to('%PDF-overwrite','UTF8')) then raise exception 'Overwrite allowed';end if;
 perform set_config('portal_ci.gen_fp',fp,true);
end $$;
reset role;
set local role portal_ci_offer_reader;
do $$ begin
 if not exists(select 1 from bito_portal_private.runtime_brochure('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved','10000000-0000-4000-8000-000000000051',1) where data=convert_to('%PDF-fixture','UTF8')) then raise exception 'Stored artifact inaccessible';end if;
end $$;
reset role;
update public.objecten set portal_ci_toestemming=null where id='20000000-0000-4000-8000-000000000051';
set local role portal_ci_brochure_generator;
do $$ begin
 if bito_portal_private.runtime_brochure_input('10000000-0000-4000-8000-000000000051',1) is not null or bito_portal_private.runtime_store_brochure('10000000-0000-4000-8000-000000000051',1,current_setting('portal_ci.gen_fp'),convert_to('%PDF-fixture','UTF8')) then raise exception 'Withdrawn release accepted';end if;
end $$;
reset role;
rollback;
select 'PASS: isolated brochure generation role, pinned snapshot, immutable artifact and withdrawal' as result;
