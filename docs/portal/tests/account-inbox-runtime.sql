\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Staging-shaped internal list, identity lookup and lifecycle control.
-- No production migrations or public API permissions.
-- Existing CRM-source fixture already supplies the email column.
update public.relatie_contactpersonen set email='synthetic-inbox@example.invalid' where id='00000000-0000-4000-8000-000000000010';
create role portal_ci_inbox_executor nologin noinherit nobypassrls;
create role portal_ci_inbox_worker nologin noinherit nobypassrls;
grant usage on schema bito_portal_private,public to portal_ci_inbox_executor;
grant usage on schema bito_portal_private to portal_ci_inbox_worker;
grant select(user_id,role) on public.user_roles to portal_ci_inbox_executor;
grant select on bito_portal_private.accounts,bito_portal_private.settings,bito_portal_private.onboarding_nda_evidence to portal_ci_inbox_executor;
grant select(id,label,soft_deleted_at) on public.relaties to portal_ci_inbox_executor;
grant select(id,label,relatie_id,portal_ci_actief,email) on public.relatie_contactpersonen to portal_ci_inbox_executor;
create policy inbox_accounts on bito_portal_private.accounts for select to portal_ci_inbox_executor using(true);
create policy inbox_settings on bito_portal_private.settings for select to portal_ci_inbox_executor using(true);
create policy inbox_registration on bito_portal_private.onboarding_nda_evidence for select to portal_ci_inbox_executor using(true);
create policy inbox_relation on public.relaties for select to portal_ci_inbox_executor using(true);
create policy inbox_contact on public.relatie_contactpersonen for select to portal_ci_inbox_executor using(true);
grant execute on function bito_portal_private.runtime_beoordeel(uuid,uuid,integer,text,uuid,uuid,boolean) to portal_ci_inbox_executor;
create function bito_portal_private.runtime_inbox_rows(p_actor uuid,p_cursor uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $rows$
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 return coalesce((select jsonb_agg(q.item order by q.id) from (
 select a.id,jsonb_build_object('id',a.id,'status',a.status,'revision',a.revision,'relatieId',a.relatie_id,'contactpersoonId',a.contactpersoon_id,'issuer',a.identity_issuer,'subject',a.identity_subject,'naam',coalesce(nullif(left(o.party->>'naam',200),''),'Investeerder')) item
 from bito_portal_private.accounts a join bito_portal_private.settings s on s.singleton and s.test_issuer=a.identity_issuer
 left join lateral(select e.party from bito_portal_private.onboarding_nda_evidence e where e.account_id=a.id order by e.account_revision desc,e.accepted_at desc,e.id desc limit 1) o on true
 where p_cursor is null or a.id>p_cursor order by a.id limit 21) q),'[]'::jsonb);
end $rows$;
create function bito_portal_private.runtime_inbox_contacts(p_actor uuid,p_account uuid,p_revision integer,p_email text)
returns jsonb language plpgsql stable security definer set search_path='' as $contacts$
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if not exists(select 1 from bito_portal_private.accounts a join bito_portal_private.settings s on s.singleton and s.test_issuer=a.identity_issuer where a.id=p_account and a.revision=p_revision) then raise exception 'onboarding_review_conflict';end if;
 if p_email is null or length(p_email)>254 or length(trim(p_email))=0 then return '[]'::jsonb;end if;
 return coalesce((select jsonb_agg(q.item order by q.id) from (
 select c.id,jsonb_build_object('relatieId',r.id,'contactpersoonId',c.id,'label',left(r.label||' — '||c.label,500)) item
 from public.relatie_contactpersonen c join public.relaties r on r.id=c.relatie_id and r.soft_deleted_at is null
 where c.portal_ci_actief and lower(trim(c.email))=p_email and nullif(trim(c.label),'') is not null and nullif(trim(r.label),'') is not null order by c.id limit 11) q),'[]'::jsonb);
end $contacts$;
create function bito_portal_private.runtime_inbox_transition(p_actor uuid,p_account uuid,p_revision integer,p_action text)
returns jsonb language plpgsql security definer set search_path='' as $transition$
declare expected_status text;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_action not in ('afwijzen','opschorten','intrekken','herbeoordelen') or p_action is null or p_revision is null or p_revision<0 or p_revision>=2147483647 then raise exception 'invalid_review';end if;
 if not exists(select 1 from bito_portal_private.accounts a join bito_portal_private.settings s on s.singleton and s.test_issuer=a.identity_issuer where a.id=p_account and a.revision=p_revision) then raise exception 'onboarding_review_conflict';end if;
 if not bito_portal_private.runtime_beoordeel(p_actor,p_account,p_revision,p_action,null,null,false) then raise exception 'onboarding_review_conflict';end if;
 expected_status:=case p_action when 'afwijzen' then 'afgewezen' when 'opschorten' then 'opgeschort' when 'intrekken' then 'ingetrokken' else 'in_beoordeling' end;
 return jsonb_build_object('ok',true,'accountId',p_account,'revision',p_revision+1,'status',expected_status);
end $transition$;
grant create on schema bito_portal_private to portal_ci_inbox_executor;
alter function bito_portal_private.runtime_inbox_rows(uuid,uuid) owner to portal_ci_inbox_executor;
alter function bito_portal_private.runtime_inbox_contacts(uuid,uuid,integer,text) owner to portal_ci_inbox_executor;
alter function bito_portal_private.runtime_inbox_transition(uuid,uuid,integer,text) owner to portal_ci_inbox_executor;
revoke create on schema bito_portal_private from portal_ci_inbox_executor;
revoke all on function bito_portal_private.runtime_inbox_rows(uuid,uuid),bito_portal_private.runtime_inbox_contacts(uuid,uuid,integer,text),bito_portal_private.runtime_inbox_transition(uuid,uuid,integer,text) from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_terms_worker,portal_ci_offer_reader,portal_ci_internal_publication,portal_ci_onboarding_review_worker;
grant execute on function bito_portal_private.runtime_inbox_rows(uuid,uuid),bito_portal_private.runtime_inbox_contacts(uuid,uuid,integer,text),bito_portal_private.runtime_inbox_transition(uuid,uuid,integer,text) to portal_ci_inbox_worker;
alter role portal_ci_inbox_worker login password 'fixture_inbox_only';
commit;
