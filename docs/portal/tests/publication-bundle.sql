\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- One request/transaction with a single expected starting revision.
-- Existing commands retain individual audit revisions. No partial success.
create function bito_portal_private.runtime_save_publication_bundle(p_actor uuid,p_id uuid,p_revision integer,p_level text,p_content jsonb,p_facts jsonb,p_relations uuid[],p_accounts uuid[],p_media jsonb default null,p_reviewed boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; consent uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 -- Keep authoritative consent reference; never accept it from this request.
 select d.toestemming_versie into consent from bito_portal_private.publication_drafts d join bito_portal_private.publications p on p.id=d.publication_id where p.id=p_id and p.revision=p_revision for update of p;
 if not found then raise exception 'publication_revision_conflict';end if;
 perform bito_portal_private.runtime_publication_command(p_actor,'opslaan',p_id,null,p_revision,p_level,p_content,consent,p_relations,p_accounts);
 result:=bito_portal_private.runtime_publication_command(p_actor,'opslaan_kenmerken',p_id,null,p_revision+1,null,p_facts);
 if p_media is not null then
  perform bito_portal_private.runtime_save_media(p_actor,p_id,p_revision+2,p_media,p_reviewed);
  result:=jsonb_set(result,'{revision}',to_jsonb(p_revision+3));
 end if;
 return result;
end $$;
grant create on schema bito_portal_private to portal_ci_publication_executor;
alter function bito_portal_private.runtime_save_publication_bundle(uuid,uuid,integer,text,jsonb,jsonb,uuid[],uuid[],jsonb,boolean) owner to portal_ci_publication_executor;
revoke create on schema bito_portal_private from portal_ci_publication_executor;
revoke all on function bito_portal_private.runtime_save_publication_bundle(uuid,uuid,integer,text,jsonb,jsonb,uuid[],uuid[],jsonb,boolean) from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_offer_reader,portal_ci_brochure_generator;
grant execute on function bito_portal_private.runtime_save_publication_bundle(uuid,uuid,integer,text,jsonb,jsonb,uuid[],uuid[],jsonb,boolean) to portal_ci_publication_writer;
commit;
