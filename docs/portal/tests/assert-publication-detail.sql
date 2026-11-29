\set ON_ERROR_STOP on
begin;
insert into public.objecten(id,label,portal_ci_beschikbaar,portal_ci_toestemming) values('20000000-0000-4000-8000-000000000071','internal-only',true,'00000000-0000-4000-8000-000000000088');
do $$
declare p uuid; a constant uuid:='00000000-0000-4000-8000-000000000001'; c constant uuid:='00000000-0000-4000-8000-000000000088'; facts constant jsonb:='{"prijsconditie":"k.k.","huurgrondslag":"contractueel","oppervlakteType":"VVO","peildatum":"2026-11-29","rendementsbasisBevestigd":true,"vergunningstatus":"Niet vergund"}';
begin
 p:=(bito_portal_private.runtime_publication_command(a,'aanmaken',null,'20000000-0000-4000-8000-000000000071',0)->>'id')::uuid;
 perform bito_portal_private.runtime_publication_command(a,'opslaan',p,null,0,'besloten','{"titel":"Fixture","regio":"Test","vastgoedtype":"Bedrijfspand","samenvatting":"Test","vraagprijs":500000,"jaarhuur":35000}',c);
 begin
  perform bito_portal_private.runtime_publication_command(a,'opslaan_kenmerken',p,null,1,null,'{"internalNote":"secret"}');
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'unexpected_fact' then raise;end if;end;
 perform bito_portal_private.runtime_publication_command(a,'opslaan_kenmerken',p,null,1,null,facts);
 perform bito_portal_private.runtime_publication_command(a,'publiceren',p,null,2);
 perform set_config('portal_ci.facts_pub',p::text,true);
end $$;
set local role portal_ci_offer_reader;
do $$
declare p uuid:=current_setting('portal_ci.facts_pub')::uuid; v jsonb; iss constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
begin
 v:=bito_portal_private.runtime_offer_detail(iss,'http-approved',p);
 if v is null then raise exception 'Detail missing for approved fixture';end if;
 if (v->'presentatie'->>'vergunningstatus') is distinct from 'Niet vergund' then raise exception 'Permit projection mismatch: %',v->'presentatie';end if;
 if (v->'presentatie'->'rendementsbasisBevestigd') is distinct from 'true'::jsonb then raise exception 'Yield basis projection mismatch: %',v->'presentatie';end if;
 if (v->'brochureBeschikbaar') is distinct from 'false'::jsonb then raise exception 'Brochure availability mismatch: %',v->'brochureBeschikbaar';end if;
 if bito_portal_private.runtime_offer_detail(iss,'http-pending',p) is not null or v::text like '%internal-only%' then raise exception 'Detail unauthorized';end if;
end $$;
reset role;
do $$
declare p uuid:=current_setting('portal_ci.facts_pub')::uuid; v jsonb; a constant uuid:='00000000-0000-4000-8000-000000000001'; c constant uuid:='00000000-0000-4000-8000-000000000088';
begin
 v:=bito_portal_private.runtime_brochure_input(p,3);
 if v->'propositie'->'presentatie'->>'vergunningstatus' is distinct from 'Niet vergund' then raise exception 'PDF facts mismatch';end if;
 perform bito_portal_private.runtime_publication_command(a,'pauzeren',p,null,3);
 perform bito_portal_private.runtime_publication_command(a,'opslaan',p,null,4,'besloten','{"titel":"Fixture","regio":"Test","vastgoedtype":"Bedrijfspand","samenvatting":"Test","vraagprijs":450000,"jaarhuur":35000}',c);
 if (select kenmerken->'rendementsbasisBevestigd' from bito_portal_private.publication_drafts where publication_id=p) is distinct from 'false'::jsonb then raise exception 'Basis not reset';end if;
end $$;
rollback;
select 'PASS: reviewed commercial facts, shared detail/PDF snapshot, yield basis reset and authorization' as result;
