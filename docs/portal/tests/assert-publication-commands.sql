\set ON_ERROR_STOP on
begin;
do $$ begin
 if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;
 if has_table_privilege('portal_ci_publication_writer','bito_portal_private.publications','SELECT,INSERT,UPDATE,DELETE')
 or has_table_privilege('portal_ci_publication_executor','bito_portal_private.publication_versions','UPDATE,DELETE')
 or has_function_privilege('portal_ci_offer_reader','bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[])','EXECUTE')
 or has_function_privilege('authenticated','bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[])','EXECUTE') then raise exception 'Writer boundary broken';end if;
end $$;
insert into public.objecten(id,label,portal_ci_beschikbaar,portal_ci_toestemming) values('20000000-0000-4000-8000-000000000010','private fixture',true,'00000000-0000-4000-8000-000000000088');
set local role portal_ci_publication_writer;
do $$
declare p uuid; r jsonb;
 admin constant uuid:='00000000-0000-4000-8000-000000000001';
 outsider constant uuid:='00000000-0000-4000-8000-000000000003';
 obj constant uuid:='20000000-0000-4000-8000-000000000010';
 consent constant uuid:='00000000-0000-4000-8000-000000000088';
 content constant jsonb:='{"titel":"Testversie 1","regio":"Testregio","vastgoedtype":"Testtype","samenvatting":"Testtekst","vraagprijs":100000}';
begin
 begin
  perform bito_portal_private.runtime_publication_command(outsider,'aanmaken',null,obj,0);
  raise exception 'unexpected_success';
 exception when insufficient_privilege then null;end;
 r:=bito_portal_private.runtime_publication_command(admin,'aanmaken',null,obj,0);p:=(r->>'id')::uuid;
 if r->>'status'<>'concept' then raise exception 'Create failed';end if;
 begin
  perform bito_portal_private.runtime_publication_command(admin,'opslaan',p,null,0,'besloten',content||'{"interne_notitie":"never"}',consent);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'unexpected_publication_field' then raise;end if;end;
 r:=bito_portal_private.runtime_publication_command(admin,'opslaan',p,null,0,'besloten',content,null);
 begin
  perform bito_portal_private.runtime_publication_command(admin,'publiceren',p,null,1);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'current_seller_consent_required' then raise;end if;end;
 r:=bito_portal_private.runtime_publication_command(admin,'opslaan',p,null,1,'geselecteerd',content,consent);
 begin
  perform bito_portal_private.runtime_publication_command(admin,'publiceren',p,null,2);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'recipient_required' then raise;end if;end;
 r:=bito_portal_private.runtime_publication_command(admin,'opslaan',p,null,2,'besloten',content,consent);
 begin
  perform bito_portal_private.runtime_publication_command(admin,'publiceren',p,null,2);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'publication_revision_conflict' then raise;end if;end;
 r:=bito_portal_private.runtime_publication_command(admin,'publiceren',p,null,3);
 if r->>'status'<>'gepubliceerd' or r->>'revision'<>'4' then raise exception 'Release failed';end if;
 begin
  perform bito_portal_private.runtime_publication_command(admin,'opslaan',p,null,4,'besloten',content,consent);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'not_editable' then raise;end if;end;
 r:=bito_portal_private.runtime_publication_command(admin,'pauzeren',p,null,4);
 r:=bito_portal_private.runtime_publication_command(admin,'opslaan',p,null,5,'besloten',content||'{"titel":"Testversie 2"}',consent);
 r:=bito_portal_private.runtime_publication_command(admin,'publiceren',p,null,6);
 if r->>'revision'<>'7' then raise exception 'Second release failed';end if;
 r:=bito_portal_private.runtime_publication_command(admin,'pauzeren',p,null,7);
 r:=bito_portal_private.runtime_publication_command(admin,'archiveren',p,null,8);
 if r->>'status'<>'gearchiveerd' then raise exception 'Archive failed';end if;
end $$;
reset role;
do $$
declare p uuid;
begin
 select id into strict p from bito_portal_private.publications where object_id='20000000-0000-4000-8000-000000000010';
 if (select count(*) from bito_portal_private.publication_events where publication_id=p)<>10 then raise exception 'Audit chain incomplete';end if;
 if (select array_agg(titel order by revision) from bito_portal_private.publication_versions where publication_id=p) is distinct from array['Testversie 1','Testversie 2'] then raise exception 'Release history altered';end if;
end $$;
rollback;
select 'PASS: internal publication commands, consent/revision guards, release history and audit' as result;
