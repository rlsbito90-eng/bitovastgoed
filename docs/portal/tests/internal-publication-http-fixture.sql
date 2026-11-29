\set ON_ERROR_STOP on
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
alter role portal_ci_internal_publication login password 'fixture_internal_publication_only';
insert into public.objecten(id,label,portal_ci_beschikbaar,portal_ci_toestemming) values
 ('20000000-0000-4000-8000-000000000101','internal canary',true,'00000000-0000-4000-8000-000000000088'),
 ('20000000-0000-4000-8000-000000000102','other object',false,null);
do $$ begin
 if has_function_privilege('portal_ci_offer_reader','bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb)','EXECUTE') or has_table_privilege('portal_ci_internal_publication','bito_portal_private.publication_drafts','SELECT,INSERT,UPDATE') or has_function_privilege('portal_ci_internal_publication','bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[])','EXECUTE') then raise exception 'Internal API isolation failed';end if;
end $$;
