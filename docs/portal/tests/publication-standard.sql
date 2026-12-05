\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- Atomic initialization only. Reuse both already validated commands, keeping
-- one transaction and audit trail. No automatic consent or recipients.
create function bito_portal_private.runtime_create_standard(p_actor uuid,p_object uuid,p_content jsonb,p_facts jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p uuid; result jsonb;
begin
 if p_facts is null or jsonb_typeof(p_facts)<>'object' or p_facts->'rendementsbasisBevestigd' is distinct from 'false'::jsonb then raise exception 'unreviewed_standard';end if;
 p:=(bito_portal_private.runtime_publication_command(p_actor,'aanmaken',null,p_object,0)->>'id')::uuid;
 perform bito_portal_private.runtime_publication_command(p_actor,'opslaan',p,null,0,'geselecteerd',p_content,null);
 result:=bito_portal_private.runtime_publication_command(p_actor,'opslaan_kenmerken',p,null,1,null,p_facts);
 return result;
end $$;
grant create on schema bito_portal_private to portal_ci_publication_executor;
alter function bito_portal_private.runtime_create_standard(uuid,uuid,jsonb,jsonb) owner to portal_ci_publication_executor;
revoke create on schema bito_portal_private from portal_ci_publication_executor;
revoke all on function bito_portal_private.runtime_create_standard(uuid,uuid,jsonb,jsonb) from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_offer_reader,portal_ci_brochure_generator;
grant execute on function bito_portal_private.runtime_create_standard(uuid,uuid,jsonb,jsonb) to portal_ci_publication_writer;
commit;
