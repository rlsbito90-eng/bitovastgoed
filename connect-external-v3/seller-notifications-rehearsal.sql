-- Review only: automatic primary-admin notification routing, optional dossier override.
do $$ begin if current_database()<>'portal_ci' or to_regnamespace('seller_v3_fixture') is null then raise exception 'Disposable seller rehearsal required';end if;end $$;
create table seller_v3_review.notification_recipients(
 release_id uuid primary key references seller_v3_review.releases(id),
 user_id uuid not null
);
alter table seller_v3_review.notification_recipients enable row level security;
revoke all on seller_v3_review.notification_recipients from public;
-- Pin the sole authorized administrator as default. With several admins and no
-- established default, never guess or distribute confidential events.
create table seller_v3_review.notification_primary(singleton boolean primary key default true check(singleton),user_id uuid not null);
alter table seller_v3_review.notification_primary enable row level security;
revoke all on seller_v3_review.notification_primary from public;
create function seller_v3_review.sole_admin() returns uuid language sql stable set search_path='' as $$
 select case when count(*)=1 then min(user_id::text)::uuid else null end
 from (select distinct user_id from public.user_roles where role='admin' and user_id is not null) a
$$;
insert into seller_v3_review.notification_primary(user_id)
select a.id from (select seller_v3_review.sole_admin() id)a where a.id is not null;
create function seller_v3_review.default_notification_admin() returns uuid language sql stable set search_path='' as $$
 select coalesce((select user_id from seller_v3_review.notification_primary where seller_v3_review.admin_ok(user_id)),seller_v3_review.sole_admin())
$$;
create function seller_v3_review.effective_notification_admin(p_release uuid) returns uuid language sql stable set search_path='' as $$
 select coalesce((select user_id from seller_v3_review.notification_recipients where release_id=p_release and seller_v3_review.admin_ok(user_id)),seller_v3_review.default_notification_admin())
$$;
create function seller_v3_review.multiple_notification_admins() returns boolean language sql stable set search_path='' as $$
 select count(distinct user_id)>1 from public.user_roles where role='admin'
$$;
revoke all on function seller_v3_review.sole_admin(),seller_v3_review.default_notification_admin(),seller_v3_review.effective_notification_admin(uuid),seller_v3_review.multiple_notification_admins() from public;
create function seller_v3_review.reconcile_message_notifications() returns void language plpgsql security definer set search_path='' as $$
begin
 -- Serialize reconciliation; no user-supplied recipient or message preview.
 perform pg_advisory_xact_lock(741852963);
 insert into seller_v3_review.notification_primary(user_id) select a.id from (select seller_v3_review.sole_admin() id)a where a.id is not null on conflict(singleton) do nothing;
 update public.notification_events e set resolved_at=clock_timestamp(),updated_at=clock_timestamp()
 where e.event_type='connect_seller_reply_due' and e.source_type='connect_seller_release' and e.resolved_at is null
 and not exists(
 select 1 from seller_v3_review.releases r cross join lateral(select seller_v3_review.effective_notification_admin(r.id) user_id)n
 join lateral(select id,direction from seller_v3_review.messages where release_id=r.id order by sent_at desc,id desc limit 1)m on true
 where n.user_id=e.user_id and r.id::text=e.source_id and m.direction='verkoper'
 and e.occurrence_key='connect_seller_reply_due:'||r.id||':'||m.id
 and seller_v3_review.admin_ok(n.user_id) and seller_v3_review.conversation_scope(r.account_id,r.id)
 and coalesce((select p.in_app_enabled from public.notification_preferences p where p.user_id=n.user_id),false));
 insert into public.notification_events(user_id,event_type,source_type,source_id,occurrence_key,title,body,priority,href,metadata)
 select n.user_id,'connect_seller_reply_due','connect_seller_release',r.id::text,
 'connect_seller_reply_due:'||r.id||':'||m.id,'Bito Connect · reactie nodig','Er staat een verkopersgesprek open. Open de beveiligde inbox.','normaal',
 '/connect/instellingen?berichten=1&gesprek='||r.id,jsonb_build_object('in_app_only',true)
 from seller_v3_review.releases r cross join lateral(select seller_v3_review.effective_notification_admin(r.id) user_id)n
 join lateral(select id,direction from seller_v3_review.messages where release_id=r.id order by sent_at desc,id desc limit 1)m on true
 where m.direction='verkoper' and seller_v3_review.admin_ok(n.user_id) and seller_v3_review.conversation_scope(r.account_id,r.id)
 and coalesce((select p.in_app_enabled from public.notification_preferences p where p.user_id=n.user_id),false)
 on conflict(user_id,occurrence_key) do update set resolved_at=null,updated_at=clock_timestamp() where public.notification_events.resolved_at is not null;
end $$;
create function seller_v3_review.message_notification_trigger() returns trigger language plpgsql security definer set search_path='' as $$
begin perform seller_v3_review.reconcile_message_notifications();return null;end $$;
create trigger seller_review_message_notification after insert on seller_v3_review.messages for each statement execute function seller_v3_review.message_notification_trigger();
create trigger seller_review_notification_release after update on seller_v3_review.releases for each statement execute function seller_v3_review.message_notification_trigger();
create trigger seller_review_notification_account after update on seller_v3_review.accounts for each statement execute function seller_v3_review.message_notification_trigger();
create trigger seller_review_notification_recipient after insert or update or delete on seller_v3_review.notification_recipients for each statement execute function seller_v3_review.message_notification_trigger();
revoke all on function seller_v3_review.reconcile_message_notifications(),seller_v3_review.message_notification_trigger() from public;
-- No executor grants for reconciliation, no push deliveries, no new CRM tasks. Existing source/role/preference
-- changes outside these triggers need a controlled periodic reconciliation before real release.

-- Only claim notifications for your own current authorized CRM identity.
-- No arbitrary recipients, no takeover of another current admin.
create function seller_v3_review.assign_notification(p_actor uuid,p_account uuid,p_release uuid,p_claim boolean) returns boolean language plpgsql security definer set search_path='' as $$
declare assigned uuid;
begin
 if not seller_v3_review.admin_ok(p_actor) or p_claim is null then raise exception 'conversation_denied' using errcode='42501';end if;
 perform 1 from seller_v3_review.accounts where id=p_account for update;
 perform 1 from seller_v3_review.releases where id=p_release and account_id=p_account for update;
 if not seller_v3_review.conversation_scope(p_account,p_release) then raise exception 'conversation_denied' using errcode='42501';end if;
 select user_id into assigned from seller_v3_review.notification_recipients where release_id=p_release for update;
 if p_claim then
  -- A sole administrator is already the default; no manual override needed.
  if not seller_v3_review.multiple_notification_admins() then return true;end if;
  if assigned is not null and assigned<>p_actor and seller_v3_review.admin_ok(assigned) then raise exception 'assignment_conflict' using errcode='23505';end if;
  insert into seller_v3_review.notification_recipients(release_id,user_id) values(p_release,p_actor) on conflict(release_id) do update set user_id=excluded.user_id;
 else
  if assigned is not null and assigned<>p_actor then raise exception 'assignment_conflict' using errcode='23505';end if;
  delete from seller_v3_review.notification_recipients where release_id=p_release and user_id=p_actor;
 end if;
 return true;
end $$;
revoke all on function seller_v3_review.assign_notification(uuid,uuid,uuid,boolean) from public;
grant execute on function seller_v3_review.assign_notification(uuid,uuid,uuid,boolean) to seller_v3_ci_admin;
-- Preserve the existing authorized inbox and enrich only its returned rows.
alter function seller_v3_review.admin_inbox(uuid,boolean) rename to admin_inbox_base;
revoke execute on function seller_v3_review.admin_inbox_base(uuid,boolean) from seller_v3_ci_admin;
create function seller_v3_review.admin_inbox(p_actor uuid,p_only_reply boolean) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p jsonb;
begin
 p:=seller_v3_review.admin_inbox_base(p_actor,p_only_reply);
 return jsonb_set(p,'{items}',coalesce((select jsonb_agg(x.row||jsonb_build_object(
 'meldingToewijzing',case when effective.user_id=p_actor then 'aan_mij' when effective.user_id is not null then 'andere_beheerder' else 'niet_toegewezen' end,
 'meldingRoute',case when n.user_id is not null and seller_v3_review.admin_ok(n.user_id) then 'handmatig' when effective.user_id is not null then 'automatisch' else 'niet_ingesteld' end,
 'meldingTeam',seller_v3_review.multiple_notification_admins()) order by x.seq)
 from jsonb_array_elements(p->'items') with ordinality as x(row,seq)
 left join seller_v3_review.notification_recipients n on n.release_id=(x.row->>'releaseId')::uuid
 cross join lateral(select seller_v3_review.effective_notification_admin((x.row->>'releaseId')::uuid) user_id)effective),'[]'::jsonb));
end $$;
revoke all on function seller_v3_review.admin_inbox(uuid,boolean) from public;
grant execute on function seller_v3_review.admin_inbox(uuid,boolean) to seller_v3_ci_admin;
