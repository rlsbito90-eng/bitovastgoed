-- Release candidate ONLY. Do not execute against production without the
-- separate reviewed installation and rollback proof. One fixed count-only
-- capability; no new login, table grant, RLS policy, or public API exposure.
-- Run in a transaction with the CRM owner. No CREATE OR REPLACE.
create function seller_v3_review.connect_dashboard_summary(p_actor uuid,p_session uuid)
returns jsonb language plpgsql stable security definer set search_path to ''
as $dashboard$
declare result jsonb;
begin
 if session_user::text is distinct from 'bito_v3_admin_login'
 or current_setting('role',true) is distinct from 'bito_v3_admin_exec'
 or not coalesce(seller_v3_review.internal_admin_open(),false)
 or not coalesce(seller_v3_review.admin_ok(p_actor),false)
 or not coalesce(bito_portal_private.runtime_internal_session_exists(p_actor,p_session),false)
 then raise exception 'dashboard_access_denied' using errcode='42501';end if;
 if not exists(select 1 from bito_portal_private.settings where singleton
    and external_issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1')
 then raise exception 'dashboard_source_not_configured';end if;

 with investor as (
  select count(*) total,count(*) filter(where a.status='goedgekeurd') approved,
   count(*) filter(where a.status='in_beoordeling') pending,
   count(*) filter(where a.status='goedgekeurd' and s.enabled and
    bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)) active
  from bito_portal_private.accounts a join bito_portal_private.settings s
   on s.singleton and s.external_issuer=a.identity_issuer
 ), seller_registration as (
  select issuer,subject from seller_v3_review.accounts
  union select issuer,subject from seller_v3_review.applications
 ), seller as (
  select count(*) filter(where a.status='approved') approved,
   count(*) filter(where a.status='approved' and c.runtime_enabled
    and seller_v3_review.contact_ok(a.relation_id,a.contact_id,a.verified_email)) active
  from seller_v3_review.accounts a cross join seller_v3_review.pilot_control c
  where c.singleton and a.issuer=c.external_issuer
 ), publication as (
  select count(*) total,count(*) filter(where status='concept') draft,
   count(*) filter(where status='gepubliceerd') published,
   count(*) filter(where status='gepauzeerd') paused,
   count(*) filter(where status='gearchiveerd') archived
  from bito_portal_private.publications
 ), open_reactions as (
  select count(*) filter(where e.kind='interesse') interest,
   count(*) filter(where e.kind='bezichtiging') viewings
  from bito_portal_private.interest_events e
  left join lateral(select status from bito_portal_private.activity_progress g
   where g.event_id=e.id order by g.version desc limit 1) g on true
  where coalesce(g.status,'ontvangen')<>'afgesloten'
 )
 select jsonb_build_object(
 'investors',i.total,'investorsApproved',i.approved,'investorsPending',i.pending,'investorsActive',i.active,
 'sellers',(select count(*) from seller_registration s where s.issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1'),
 'sellersApproved',s.approved,'sellersActive',s.active,
 'sellersPending',(select count(*) from seller_v3_review.applications a
   where a.issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1'),
 'objects',p.total,'objectsDraft',p.draft,'objectsPublished',p.published,'objectsPaused',p.paused,'objectsArchived',p.archived,
 'intakes',(select count(*) from seller_v3_review.intakes where status='ontvangen'),
 'messages',(select count(*) from seller_v3_review.releases r
   join lateral(select direction from seller_v3_review.messages m
    where m.release_id=r.id order by m.sent_at desc,m.id desc limit 1) m on true
   where m.direction='verkoper' and seller_v3_review.conversation_scope(r.account_id,r.id)),
 'interest',e.interest,'viewings',e.viewings,
 'bids',(select count(distinct b.id) from bito_portal_private.bid_receipts r join public.biedingen b on b.id=r.bid_id
   where b.status::text in ('ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd')),
 'legal',(select count(*) from bito_portal_private.agreement_template_drafts d
   where not exists(select 1 from bito_portal_private.agreement_template_reviews r
    where r.template_key=d.template_key and r.revision=d.revision))
 ) into result from investor i cross join seller s cross join publication p cross join open_reactions e;
 return result;
end $dashboard$;
revoke all on function seller_v3_review.connect_dashboard_summary(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function seller_v3_review.connect_dashboard_summary(uuid,uuid) to bito_v3_admin_exec;
-- Intentionally no grant to the login role; exact SET LOCAL ROLE required.

-- Drill-down is limited to opaque object IDs or template keys and counts.
-- Stable keyset pagination: no unbounded response, no contact or object data.
create function seller_v3_review.connect_dashboard_drilldown(p_actor uuid,p_session uuid,p_metric text,p_cursor text)
returns jsonb language plpgsql stable security definer set search_path to ''
as $drilldown$
declare result jsonb;
begin
 if session_user::text is distinct from 'bito_v3_admin_login'
 or current_setting('role',true) is distinct from 'bito_v3_admin_exec'
 or not coalesce(seller_v3_review.internal_admin_open(),false)
 or not coalesce(seller_v3_review.admin_ok(p_actor),false)
 or not coalesce(bito_portal_private.runtime_internal_session_exists(p_actor,p_session),false)
 then raise exception 'dashboard_access_denied' using errcode='42501';end if;
 if p_metric is null or p_metric not in ('objects','objectsDraft','objectsPublished','objectsPaused','objectsArchived','interest','viewings','bids','legal')
 or (p_cursor is not null and (length(p_cursor)>80 or
  (p_metric='legal' and p_cursor!~'^[a-z][a-z0-9_]{0,79}$') or
  (p_metric<>'legal' and p_cursor!~'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')))
 then raise exception 'invalid_dashboard_filter' using errcode='22023';end if;
 with matches as (
  select p.object_id::text key,1::bigint n from bito_portal_private.publications p
  where p_metric='objects' or p.status=case p_metric when 'objectsDraft' then 'concept' when 'objectsPublished' then 'gepubliceerd' when 'objectsPaused' then 'gepauzeerd' when 'objectsArchived' then 'gearchiveerd' end
  union all
  select p.object_id::text,count(*) from bito_portal_private.interest_events e
   join bito_portal_private.publications p on p.id=e.publication_id
   left join lateral(select status from bito_portal_private.activity_progress g where g.event_id=e.id order by g.version desc limit 1) g on true
   where ((p_metric='interest' and e.kind='interesse') or (p_metric='viewings' and e.kind='bezichtiging'))
    and coalesce(g.status,'ontvangen')<>'afgesloten' group by p.object_id
  union all
  select p.object_id::text,count(distinct b.id) from bito_portal_private.bid_receipts r
   join public.biedingen b on b.id=r.bid_id
   join bito_portal_private.publications p on p.id=r.publication_id
   where p_metric='bids' and b.status::text in ('ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd') group by p.object_id
  union all
  select d.template_key,1::bigint from bito_portal_private.agreement_template_drafts d
   where p_metric='legal' and not exists(select 1 from bito_portal_private.agreement_template_reviews r where r.template_key=d.template_key and r.revision=d.revision)
 ), page as (
  select key,n from matches where p_cursor is null or key collate "C">p_cursor collate "C" order by key collate "C" limit 101
 ), numbered as (
  select key,n,row_number() over(order by key collate "C") pos from page
 )
 select jsonb_build_object('metric',p_metric,
 'items',coalesce(jsonb_agg(jsonb_build_object('key',key,'count',n) order by pos) filter(where pos<=100),'[]'::jsonb),
 'nextCursor',case when count(*)>100 then max(key) filter(where pos=100) else null end)
 into result from numbered;
 return result;
end $drilldown$;
revoke all on function seller_v3_review.connect_dashboard_drilldown(uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function seller_v3_review.connect_dashboard_drilldown(uuid,uuid,text,text) to bito_v3_admin_exec;
