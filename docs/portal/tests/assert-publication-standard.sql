\set ON_ERROR_STOP on
begin;
insert into public.objecten(id,label) values('20000000-0000-4000-8000-000000000081','fixture'),('20000000-0000-4000-8000-000000000082','fixture rollback');
set local role portal_ci_publication_writer;
do $$
declare a constant uuid:='00000000-0000-4000-8000-000000000001'; result jsonb; p uuid;
begin
 result:=bito_portal_private.runtime_create_standard(a,'20000000-0000-4000-8000-000000000081','{"titel":"Bedrijfspand","regio":"Locatie op aanvraag","vastgoedtype":"Bedrijfspand","samenvatting":"","vraagprijs":500000}','{"rendementsbasisBevestigd":false,"oppervlakteType":"VVO"}');
 p:=(result->>'id')::uuid;
 if result->>'status'<>'concept' or (result->>'revision')::integer<>2 then raise exception 'Initialization failed';end if;
 perform set_config('portal_ci.standard_pub',p::text,true);
 begin
  perform bito_portal_private.runtime_create_standard(a,'20000000-0000-4000-8000-000000000082','{"titel":"Test"}','{"rendementsbasisBevestigd":false,"internalNote":"not allowed"}');
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'unexpected_fact' then raise;end if;end;
end $$;
reset role;
do $$ begin
 if exists(select 1 from bito_portal_private.publications where object_id='20000000-0000-4000-8000-000000000082') then raise exception 'Partial initialization';end if;
 if not exists(select 1 from bito_portal_private.publication_drafts where publication_id=current_setting('portal_ci.standard_pub')::uuid and niveau='geselecteerd' and toestemming_versie is null and cardinality(relaties)=0 and kenmerken->>'oppervlakteType'='VVO') then raise exception 'Unexpected permissions or facts';end if;
end $$;
rollback;
select 'PASS: atomic standard draft initialization, no auto consent or recipients' as result;
