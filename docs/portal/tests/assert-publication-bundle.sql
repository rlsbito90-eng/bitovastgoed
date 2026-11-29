\set ON_ERROR_STOP on
begin;
insert into public.objecten(id,label) values('20000000-0000-4000-8000-000000000091','fixture');
set local role portal_ci_publication_writer;
do $$
declare a constant uuid:='00000000-0000-4000-8000-000000000001'; p uuid; r jsonb;
begin
 p:=(bito_portal_private.runtime_create_standard(a,'20000000-0000-4000-8000-000000000091','{"titel":"Before"}','{"rendementsbasisBevestigd":false}')->>'id')::uuid;
 perform set_config('portal_ci.bundle_pub',p::text,true);
 begin
  perform bito_portal_private.runtime_save_publication_bundle(a,p,2,'besloten','{"titel":"Wrong"}','{"rendementsbasisBevestigd":false}','{}','{}','[]',false);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'invalid_media_selection' then raise;end if;end;
 r:=bito_portal_private.runtime_save_publication_bundle(a,p,2,'besloten','{"titel":"After"}','{"rendementsbasisBevestigd":false,"vergunningstatus":"Niet vergund"}','{}','{}','[]',true);
 if (r->>'revision')::integer<>5 then raise exception 'Bundle revision incorrect';end if;
end $$;
reset role;
do $$ begin
 if not exists(select 1 from bito_portal_private.publication_drafts where publication_id=current_setting('portal_ci.bundle_pub')::uuid and inhoud->>'titel'='After' and kenmerken->>'vergunningstatus'='Niet vergund' and toestemming_versie is null) then raise exception 'Bundle not saved';end if;
 if (select count(*) from bito_portal_private.publication_events where publication_id=current_setting('portal_ci.bundle_pub')::uuid)<>6 then raise exception 'Bundle audit incorrect';end if;
end $$;
rollback;
select 'PASS: atomic combined publication save and failed media rollback' as result;
