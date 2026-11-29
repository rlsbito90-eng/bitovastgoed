\set ON_ERROR_STOP on
begin;
do $$
declare i integer; pub uuid; obj uuid; a uuid; other uuid;
 admin constant uuid:='00000000-0000-4000-8000-000000000001';
 rel constant uuid:='00000000-0000-4000-8000-000000000010';
 rel2 constant uuid:='00000000-0000-4000-8000-000000000099';
 consent constant uuid:='00000000-0000-4000-8000-000000000088';
begin
 if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;
 insert into public.relaties(id,label) values(rel2,'second fixture');
 insert into public.relatie_contactpersonen(id,relatie_id,label) values(rel2,rel2,'second fixture');
 a:=bito_portal_private.registreer_account('https://abcdefghijklmnopqrst.supabase.co/auth/v1','offer-a');
 other:=bito_portal_private.registreer_account('https://abcdefghijklmnopqrst.supabase.co/auth/v1','offer-b');
 if not bito_portal_private.beoordeel_account(admin,a,0,'goedkeuren',rel,rel,true) or not bito_portal_private.beoordeel_account(admin,other,0,'goedkeuren',rel2,rel2,true) then raise exception 'Approval fixture failed';end if;
 for i in 1..7 loop
  pub:=('10000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid;
  obj:=('20000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid;
  insert into public.objecten(id,label,portal_ci_beschikbaar,portal_ci_toestemming) values(obj,'private fixture',i<>6,case when i=7 then null else consent end);
  insert into bito_portal_private.publications(id,object_id,revision) values(pub,obj,1);
  insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,released_by)
   values(pub,1,case i when 2 then 'geselecteerd' when 3 then 'vertrouwelijk' when 4 then 'openbaar' else 'besloten' end,consent,'Fixture '||i,'Testregio','Testtype','Testtekst',admin);
  update bito_portal_private.publications set released_revision=1,status=case when i=5 then 'gepauzeerd' else 'gepubliceerd' end where id=pub;
  if i=2 then insert into bito_portal_private.publication_relation_grants values(pub,1,rel);end if;
  if i=3 then insert into bito_portal_private.publication_account_grants values(pub,1,a);end if;
 end loop;
 if has_table_privilege('portal_ci_offer_reader','public.objecten','SELECT') or has_any_column_privilege('portal_ci_offer_reader','public.objecten','SELECT') or has_table_privilege('portal_ci_offer_reader','bito_portal_private.publications','SELECT,INSERT,UPDATE,DELETE') then raise exception 'Direct read/write allowed';end if;
 if has_function_privilege('portal_ci_registration','bito_portal_private.runtime_offers(text,text,uuid,uuid,integer)','EXECUTE') or has_function_privilege('authenticated','bito_portal_private.runtime_offers(text,text,uuid,uuid,integer)','EXECUTE') or pg_has_role('portal_ci_offer_reader','portal_ci_offer_executor','MEMBER') then raise exception 'Role separation failed';end if;
end $$;
set local role portal_ci_offer_reader;
do $$
declare issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
begin
 if (select count(*) from bito_portal_private.runtime_offers(issuer,'offer-a',null,null,50))<>4 then raise exception 'Wrong A visibility';end if;
 if (select count(*) from bito_portal_private.runtime_offers(issuer,'offer-b',null,null,50))<>2 then raise exception 'Wrong B visibility';end if;
 if (select array_agg(titel order by id) from bito_portal_private.runtime_offers(issuer,'offer-b',null,null,2)) is distinct from array['Fixture 1','Fixture 4'] then raise exception 'Authorization after pagination';end if;
 if (select count(*) from bito_portal_private.runtime_offers(issuer,'offer-b','10000000-0000-4000-8000-000000000001',null,50))<>1 then raise exception 'Cursor failure';end if;
 if exists(select 1 from bito_portal_private.runtime_offers(issuer,'offer-b',null,'10000000-0000-4000-8000-000000000003',1)) then raise exception 'Confidential detail exposed';end if;
 if exists(select 1 from bito_portal_private.runtime_offers(issuer,'http-pending',null,null,50)) or exists(select 1 from bito_portal_private.runtime_offers(issuer,'http-revoked',null,null,50)) or exists(select 1 from bito_portal_private.runtime_offers('https://wrong.invalid','offer-a',null,null,50)) then raise exception 'Unauthorized identity allowed';end if;
end $$;
reset role;
update public.objecten set portal_ci_toestemming=null where id='20000000-0000-4000-8000-000000000001';
delete from bito_portal_private.publication_relation_grants where publication_id='10000000-0000-4000-8000-000000000002';
set local role portal_ci_offer_reader;
do $$ begin
 if (select count(*) from bito_portal_private.runtime_offers('https://abcdefghijklmnopqrst.supabase.co/auth/v1','offer-a',null,null,50))<>2 then raise exception 'Live consent/grant withdrawal ignored';end if;
end $$;
reset role;
update public.relatie_contactpersonen set portal_ci_actief=false where id='00000000-0000-4000-8000-000000000010';
set local role portal_ci_offer_reader;
do $$ begin
 if exists(select 1 from bito_portal_private.runtime_offers('https://abcdefghijklmnopqrst.supabase.co/auth/v1','offer-a',null,null,50)) then raise exception 'Inactive contact allowed';end if;
end $$;
reset role;
update bito_portal_private.settings set enabled=false;
set local role portal_ci_offer_reader;
do $$ begin
 if exists(select 1 from bito_portal_private.runtime_offers('https://abcdefghijklmnopqrst.supabase.co/auth/v1','offer-b',null,null,50)) then raise exception 'Disabled portal allowed';end if;
end $$;
reset role;
rollback;
select 'PASS: publication snapshot, four access levels, pre-pagination filtering and current permissions' as result;
