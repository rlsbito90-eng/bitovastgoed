-- DISPOSABLE REVIEW ONLY. Exact linked dossier projections; no new write path.
do $guard$ begin
 if current_database()<>'portal_ci' or current_user<>'postgres' or session_user<>'postgres'
 or not exists(select 1 from pg_roles where rolname=current_user and rolsuper)
 then raise exception 'Wrong brokerage linked review target';end if;
end $guard$;
grant select(id,object_id,soft_deleted_at) on public.deals to bito_review_brokerage_reader;
grant select(id,object_id,currency) on public.biedingen to bito_review_brokerage_reader;
grant select(id,soft_deleted_at) on public.relaties to bito_review_brokerage_reader;
create function bito_portal_private.review_brokerage_linked(p_actor uuid,p_scope text,p_target uuid,p_object uuid,p_after uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $fn$
begin
 if p_actor is null or not exists(select 1 from public.user_roles where user_id=p_actor and role::text='admin')
 or p_target is null or p_scope is null or p_scope not in ('deal','bod','relatie')
 or (p_scope='relatie' and (p_object is not null or not exists(select 1 from public.relaties where id=p_target and soft_deleted_at is null)))
 or (p_scope='deal' and (p_object is null or not exists(select 1 from public.deals where id=p_target and object_id=p_object and soft_deleted_at is null)))
 or (p_scope='bod' and (p_object is null or not exists(select 1 from public.biedingen where id=p_target and object_id=p_object and currency='EUR')))
 then raise exception 'Brokerage linked access denied' using errcode='42501';end if;
 return (select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]'::jsonb) from (
 select s.id,s.object_id,s.payer_id,s.payer_side,r.revision,r.status,r.gross_cents,r.bito_share_bp,r.bid_id,r.deal_id,
 case when p_scope='relatie' then (select (j->>'shareBp')::integer from jsonb_array_elements(r.partner_allocations) j where j->>'relationId'=p_target::text) else null end as partner_share_bp
 from bito_portal_private.brokerage_streams s
 join public.objecten o on o.id=s.object_id and o.soft_deleted_at is null
 join lateral(select revision,status,gross_cents,bito_share_bp,bid_id,deal_id,partner_allocations from bito_portal_private.brokerage_revisions where stream_id=s.id order by revision desc limit 1) r on true
 where (p_after is null or s.id>p_after) and
 ((p_scope='deal' and s.object_id=p_object and r.deal_id=p_target)
 or (p_scope='bod' and s.object_id=p_object and r.bid_id=p_target)
 or (p_scope='relatie' and (s.payer_id=p_target or exists(select 1 from jsonb_array_elements(r.partner_allocations) j where j->>'relationId'=p_target::text))))
 order by s.id limit 50) x);
end $fn$;
alter function bito_portal_private.review_brokerage_linked(uuid,text,uuid,uuid,uuid) owner to bito_review_brokerage_reader;
revoke all on function bito_portal_private.review_brokerage_linked(uuid,text,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function bito_portal_private.review_brokerage_linked(uuid,text,uuid,uuid,uuid) to bito_review_brokerage_read_transport;
