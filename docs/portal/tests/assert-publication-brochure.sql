\set ON_ERROR_STOP on
begin;
do $$
declare p uuid; admin constant uuid:='00000000-0000-4000-8000-000000000001'; obj constant uuid:='20000000-0000-4000-8000-000000000031'; consent constant uuid:='00000000-0000-4000-8000-000000000088';
begin
 if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;
 insert into public.objecten(id,label,portal_ci_beschikbaar,portal_ci_toestemming) values(obj,'fixture',true,consent);
 p:=(bito_portal_private.runtime_publication_command(admin,'aanmaken',null,obj,0)->>'id')::uuid;
 perform bito_portal_private.runtime_publication_command(admin,'opslaan',p,null,0,'besloten','{"titel":"Brochurefixture","regio":"Testregio","vastgoedtype":"Testtype","samenvatting":"Testtekst"}',consent);
 perform bito_portal_private.runtime_publication_command(admin,'publiceren',p,null,1);
 insert into bito_portal_private.released_brochures values(p,2,convert_to('%PDF-fixture','UTF8'),true);
 perform set_config('portal_ci.brochure_pub',p::text,true);
 if has_table_privilege('portal_ci_offer_reader','bito_portal_private.released_brochures','SELECT,INSERT') or has_function_privilege('authenticated','bito_portal_private.runtime_brochure(text,text,uuid,integer)','EXECUTE') then raise exception 'Brochure boundary failed';end if;
end $$;
set local role portal_ci_offer_reader;
do $$
declare p uuid:=current_setting('portal_ci.brochure_pub')::uuid; issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
begin
 if not exists(select 1 from bito_portal_private.runtime_brochure(issuer,'http-approved',p,2) where data=convert_to('%PDF-fixture','UTF8')) then raise exception 'Brochure denied';end if;
 if exists(select 1 from bito_portal_private.runtime_brochure(issuer,'http-pending',p,2)) or exists(select 1 from bito_portal_private.runtime_brochure(issuer,'http-approved',p,1)) or exists(select 1 from bito_portal_private.runtime_brochure('wrong','http-approved',p,2)) then raise exception 'Unauthorized brochure';end if;
end $$;
reset role;
update public.objecten set portal_ci_toestemming=null where id='20000000-0000-4000-8000-000000000031';
set local role portal_ci_offer_reader;
do $$ begin
 if exists(select 1 from bito_portal_private.runtime_brochure('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved',current_setting('portal_ci.brochure_pub')::uuid,2)) then raise exception 'Withdrawn brochure returned';end if;
end $$;
reset role;
rollback;
select 'PASS: brochure-only artifact, current publication revision and authorization' as result;
