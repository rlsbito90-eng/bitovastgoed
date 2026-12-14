-- Disposable acquisition notification integration, same default routing as conversations.
do $$ begin if current_database()<>'portal_ci' or to_regnamespace('seller_v3_fixture') is null then raise exception 'Disposable seller rehearsal required';end if;end $$;
create function seller_v3_review.reconcile_intake_notifications() returns void language plpgsql security definer set search_path='' as $$
declare recipient uuid;
begin
 perform pg_advisory_xact_lock(741852968);
 recipient:=seller_v3_review.default_notification_admin();
 update public.notification_events e set resolved_at=clock_timestamp(),updated_at=clock_timestamp()
 where e.event_type='connect_seller_intake_due' and e.source_type='connect_seller_intake' and e.resolved_at is null
 and not exists(select 1 from seller_v3_review.intakes i where i.id::text=e.source_id and i.status='ontvangen' and e.user_id=recipient and coalesce((select in_app_enabled from public.notification_preferences where user_id=recipient),false));
 insert into public.notification_events(user_id,event_type,source_type,source_id,occurrence_key,title,body,priority,href,metadata)
 select recipient,'connect_seller_intake_due','connect_seller_intake',i.id::text,'connect_seller_intake_due:'||i.id,
 'Bito Connect · vastgoedaanmelding','Er is nieuw vastgoed aangemeld. Open de beveiligde beoordelingslijst.','normaal','/connect/instellingen?aanmeldingen=1',jsonb_build_object('in_app_only',true)
 from seller_v3_review.intakes i where i.status='ontvangen' and recipient is not null and coalesce((select in_app_enabled from public.notification_preferences where user_id=recipient),false)
 on conflict(user_id,occurrence_key) do update set resolved_at=null,updated_at=clock_timestamp() where public.notification_events.resolved_at is not null;
end $$;
create function seller_v3_review.intake_notification_trigger() returns trigger language plpgsql security definer set search_path='' as $$
begin perform seller_v3_review.reconcile_intake_notifications();return null;end $$;
create trigger seller_review_intake_notification after insert or update on seller_v3_review.intakes for each statement execute function seller_v3_review.intake_notification_trigger();
revoke all on function seller_v3_review.reconcile_intake_notifications(),seller_v3_review.intake_notification_trigger() from public;
