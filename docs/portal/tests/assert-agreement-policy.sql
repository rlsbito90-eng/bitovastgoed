\set ON_ERROR_STOP on
begin;
-- Existing verified synthetic account; dedicated publication fixtures.
insert into public.objecten(id,label,portal_ci_beschikbaar,portal_ci_toestemming) values
 ('20000000-0000-4000-8000-000000000141','fixture',true,'00000000-0000-4000-8000-000000000088'),
 ('20000000-0000-4000-8000-000000000142','fixture',true,'00000000-0000-4000-8000-000000000088');
insert into bito_portal_private.publications(id,object_id,revision) values
 ('10000000-0000-4000-8000-000000000141','20000000-0000-4000-8000-000000000141',1),
 ('10000000-0000-4000-8000-000000000142','20000000-0000-4000-8000-000000000142',1);
insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,released_by)
select id,1,'besloten','00000000-0000-4000-8000-000000000088','Fixture','Test','Test','Test','00000000-0000-4000-8000-000000000001' from bito_portal_private.publications where id in ('10000000-0000-4000-8000-000000000141','10000000-0000-4000-8000-000000000142');
update bito_portal_private.publications set released_revision=1,status='gepubliceerd' where id in ('10000000-0000-4000-8000-000000000141','10000000-0000-4000-8000-000000000142');
update bito_portal_private.settings set enabled=true;
do $$ begin
 if has_table_privilege('portal_ci_agreement_user','bito_portal_private.agreement_acceptances','SELECT,INSERT,UPDATE') or has_function_privilege('portal_ci_agreement_user','bito_portal_private.configure_agreement_policy(uuid,uuid,integer,boolean,text,boolean,text,text[])','EXECUTE') then raise exception 'Role boundary';end if;
end $$;
set local role portal_ci_agreement_user;
do $$ begin
 if bito_portal_private.agreement_status('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved','10000000-0000-4000-8000-000000000141',1,'bod') is distinct from 'niet_ingesteld' then raise exception 'Unconfigured must not waive requirements';end if;
end $$;
reset role;
set local role portal_ci_agreement_writer;
select bito_portal_private.configure_agreement_policy('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000141',1,true,'Synthetic NDA fixture',false,null,'{}');
select bito_portal_private.configure_agreement_policy('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000142',1,false,null,true,'Synthetic fee fixture',array['bezichtiging','bod']);
reset role;
set local role portal_ci_agreement_user;
do $$
declare i constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';s constant text:='http-approved';a constant uuid:='10000000-0000-4000-8000-000000000141';b constant uuid:='10000000-0000-4000-8000-000000000142';h text;e uuid;
begin
 if bito_portal_private.agreement_status(i,s,a,1,'brochure') is distinct from 'nda_verplicht' then raise exception 'NDA bypass';end if;
 if exists(select 1 from bito_portal_private.agreement_terms(i,s,a,1,'fee')) then raise exception 'Disabled fee exposed';end if;
 select hash into h from bito_portal_private.agreement_terms(i,s,a,1,'nda');
 if h is null then raise exception 'NDA terms absent';end if;
 e:=bito_portal_private.accept_agreement(i,s,a,1,'nda',h,true);
 if e is distinct from bito_portal_private.accept_agreement(i,s,a,1,'nda',h,true) then raise exception 'Duplicate acceptance';end if;
 if bito_portal_private.agreement_status(i,s,a,1,'bod') is distinct from 'toegestaan' then raise exception 'Disabled fee blocks buyer';end if;
 if bito_portal_private.agreement_status(i,s,b,1,'interesse') is distinct from 'toegestaan' or bito_portal_private.agreement_status(i,s,b,1,'bod') is distinct from 'fee_verplicht' then raise exception 'Fee stage invalid';end if;
 select hash into h from bito_portal_private.agreement_terms(i,s,b,1,'fee');
 begin
  perform bito_portal_private.accept_agreement(i,s,b,1,'fee',repeat('0',64),true);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'terms_not_available' then raise;end if;end;
 perform bito_portal_private.accept_agreement(i,s,b,1,'fee',h,true);
 if bito_portal_private.agreement_status(i,s,b,1,'bod') is distinct from 'toegestaan' or bito_portal_private.agreement_status(i,'http-pending',b,1,'bod') is distinct from 'geen_toegang' or bito_portal_private.agreement_status(i,s,b,2,'bod') is distinct from 'geen_toegang' then raise exception 'Acceptance scope invalid';end if;
end $$;
reset role;
update bito_portal_private.publications set status='gepauzeerd' where id='10000000-0000-4000-8000-000000000142';
set local role portal_ci_agreement_user;
do $$ begin
 if bito_portal_private.agreement_status('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved','10000000-0000-4000-8000-000000000142',1,'bod') is distinct from 'geen_toegang' then raise exception 'Acceptance is not access grant';end if;
end $$;
reset role;
rollback;
select 'PASS: independent NDA and buyer fee switch, immutable acceptance and version scope' as result;
