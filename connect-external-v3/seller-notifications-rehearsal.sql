-- Review only: existing CRM notification event shape, explicitly assigned internal recipient.
do $$ begin if current_database()<>'portal_ci' or to_regnamespace('seller_v3_fixture') is null then raise exception 'Disposable seller rehearsal required';end if;end $$;
create table seller_v3_review.notification_recipients(
 release_id uuid primary key references seller_v3_review.releases(id),
 user_id uuid not null
);
alter table seller_v3_review.notification_recipients enable row level security;
revoke all on seller_v3_review.notification_recipients from public;
create function seller_v3_review.reconcile_message_notifications() returns void language plpgsql security definer set search_path='' as $$
begin
 -- Serialize reconciliation; no user-supplied recipient or message preview.
 perform pg_advisory_xact_lock(741852963);
 update public.notification_events e set resolved_at=clock_timestamp(),updated_at=clock_timestamp()
 where e.event_type='connect_seller_reply_due' and e.source_type='connect_seller_release' and e.resolved_at is null
 and not exists(
 select 1 from seller_v3_review.notification_recipients n join seller_v3_review.releases r on r.id=n.release_id
 join lateral(select id,direction from seller_v3_review.messages where release_id=r.id order by sent_at desc,id desc limit 1)m on true
 where n.user_id=e.user_id and r.id::text=e.source_id and m.direction='verkoper'
 and e.occurrence_key='connect_seller_reply_due:'||r.id||':'||m.id
 and seller_v3_review.admin_ok(n.user_id) and seller_v3_review.conversation_scope(r.account_id,r.id)
 and coalesce((select p.in_app_enabled from public.notification_preferences p where p.user_id=n.user_id),false));
 insert into public.notification_events(user_id,event_type,source_type,source_id,occurrence_key,title,body,priority,href,metadata)
 select n.user_id,'connect_seller_reply_due','connect_seller_release',r.id::text,
 'connect_seller_reply_due:'||r.id||':'||m.id,'Bito Connect · reactie nodig','Er staat een verkopersgesprek open. Open de beveiligde inbox.','normaal',
 '/connect/instellingen?berichten=1&gesprek='||r.id,jsonb_build_object('in_app_only',true)
 from seller_v3_review.notification_recipients n join seller_v3_review.releases r on r.id=n.release_id
 join lateral(select id,direction from seller_v3_review.messages where release_id=r.id order by sent_at desc,id desc limit 1)m on true
 where m.direction='verkoper' and seller_v3_review.admin_ok(n.user_id) and seller_v3_review.conversation_scope(r.account_id,r.id)
 and coalesce((select p.in_app_enabled from public.notification_preferences p where p.user_id=n.user_id),false)
 on conflict(user_id,occurrence_key) do nothing;
end $$;
create function seller_v3_review.message_notification_trigger() returns trigger language plpgsql security definer set search_path='' as $$
begin perform seller_v3_review.reconcile_message_notifications();return null;end $$;
create trigger seller_review_message_notification after insert on seller_v3_review.messages for each statement execute function seller_v3_review.message_notification_trigger();
create trigger seller_review_notification_release after update on seller_v3_review.releases for each statement execute function seller_v3_review.message_notification_trigger();
create trigger seller_review_notification_account after update on seller_v3_review.accounts for each statement execute function seller_v3_review.message_notification_trigger();
create trigger seller_review_notification_recipient after insert or update or delete on seller_v3_review.notification_recipients for each statement execute function seller_v3_review.message_notification_trigger();
revoke all on function seller_v3_review.reconcile_message_notifications(),seller_v3_review.message_notification_trigger() from public;
-- No executor grants, no push deliveries, no new CRM tasks. Existing source/role/preference
-- changes outside these triggers need a controlled periodic reconciliation before real release.
