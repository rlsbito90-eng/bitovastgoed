-- Included inside the fresh-schema rollback, after the owner-only rehearsal.
-- This tests a single NOLOGIN executor, not the complete action worker boundary.
do $guard$ begin
 if current_database()<>'portal_ci' or to_regclass('bito_portal_private.interest_followups') is null then raise exception 'Not a disposable fresh candidate';end if;
end $guard$;
create role portal_ci_fresh_followup_executor nologin noinherit nobypassrls;
grant usage on schema public,bito_portal_private to portal_ci_fresh_followup_executor;
grant select(user_id,role) on public.user_roles to portal_ci_fresh_followup_executor;
grant select(id,owner_user_id,object_id,relatie_id,source_kind,source_id,source_slot,status,soft_deleted_at,created_at) on public.taken to portal_ci_fresh_followup_executor;
grant insert(owner_user_id,titel,type_taak,prioriteit,status,object_id,relatie_id,source_kind,source_id,source_slot) on public.taken to portal_ci_fresh_followup_executor;
grant select on bito_portal_private.interest_events,bito_portal_private.interest_followups to portal_ci_fresh_followup_executor;
grant select(id,object_id) on bito_portal_private.publications to portal_ci_fresh_followup_executor;
grant select(publication_id,revision,released_by) on bito_portal_private.publication_versions to portal_ci_fresh_followup_executor;
grant insert(event_id),update(task_id,assigned_at) on bito_portal_private.interest_followups to portal_ci_fresh_followup_executor;
grant execute on function bito_portal_private.link_interest_followup(uuid,uuid) to portal_ci_fresh_followup_executor;
alter table public.taken enable row level security;
create policy fresh_followup_task_read on public.taken for select to portal_ci_fresh_followup_executor using(true);
create policy fresh_followup_task_insert on public.taken for insert to portal_ci_fresh_followup_executor with check(source_kind='object_pipeline' and source_slot in ('connect_interesse','connect_bezichtiging','connect_bod') and status='open');
create policy fresh_followup_role_read on public.user_roles for select to portal_ci_fresh_followup_executor using(role in ('admin','medewerker'));
create policy fresh_followup_event_read on bito_portal_private.interest_events for select to portal_ci_fresh_followup_executor using(true);
create policy fresh_followup_publication_read on bito_portal_private.publications for select to portal_ci_fresh_followup_executor using(true);
create policy fresh_followup_version_read on bito_portal_private.publication_versions for select to portal_ci_fresh_followup_executor using(true);
create policy fresh_followup_link_read on bito_portal_private.interest_followups for select to portal_ci_fresh_followup_executor using(true);
create policy fresh_followup_link_insert on bito_portal_private.interest_followups for insert to portal_ci_fresh_followup_executor with check(task_id is null and assigned_at is null);
create policy fresh_followup_link_update on bito_portal_private.interest_followups for update to portal_ci_fresh_followup_executor using(true) with check(task_id is not null and assigned_at is not null);
-- Remove one link only in the synthetic rollback to exercise a real relink
-- under the restricted role, rather than only testing the owner path.
delete from bito_portal_private.interest_followups where event_id=(select id from bito_portal_private.interest_events where kind='bezichtiging' limit 1);
set local role portal_ci_fresh_followup_executor;
do $rights$
declare e uuid; linked uuid;
begin
 select id into strict e from bito_portal_private.interest_events where kind='bezichtiging';
 linked:=bito_portal_private.link_interest_followup(e,null);
 if linked is null or bito_portal_private.link_interest_followup(e,null) is distinct from linked then raise exception 'Restricted followup relink failed';end if;
 if has_table_privilege(current_user,'bito_portal_private.accounts','SELECT') or has_table_privilege(current_user,'public.biedingen','INSERT') or has_table_privilege(current_user,'public.object_pipeline','UPDATE') or has_column_privilege(current_user,'public.taken','deadline','UPDATE') or has_function_privilege(current_user,'bito_portal_private.runtime_v1_action(text,text,text,jsonb)','EXECUTE') then raise exception 'Followup executor has unrelated privileges';end if;
 begin
  perform 1 from bito_portal_private.accounts;
  raise exception 'unexpected_success';
 exception when insufficient_privilege then null;end;
end $rights$;
reset role;
select 'PASS: fresh restricted followup executor relink and denied unrelated access' as result;
