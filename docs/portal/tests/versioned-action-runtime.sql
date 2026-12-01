\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Separate V1 action transport. Existing validated CRM writes remain the
-- transaction implementation; old consent commands are not exposed here.
create role portal_ci_v1_action_executor nologin noinherit nobypassrls;
create role portal_ci_v1_action_worker nologin noinherit nobypassrls;
grant usage on schema bito_portal_private to portal_ci_v1_action_executor,portal_ci_v1_action_worker;
create function bito_portal_private.runtime_v1_locked_page(p_issuer text,p_subject text,p_email text,p_after uuid,p_limit integer)
returns table(id uuid,revision integer) language sql stable security definer set search_path='' as $locked$
 select p.id,v.revision
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.test_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and c.portal_ci_actief
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 join public.objecten o on o.id=p.object_id and o.portal_ci_beschikbaar and o.portal_ci_toestemming=v.toestemming_versie
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 25
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))


 and bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email)

 and bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p.id,v.revision,'detail')='object_nda_verplicht'
 order by p.id limit least(greatest(coalesce(p_limit,0),0),25)
$locked$;
grant create on schema bito_portal_private to portal_ci_offer_executor;
alter function bito_portal_private.runtime_v1_locked_page(text,text,text,uuid,integer) owner to portal_ci_offer_executor;
revoke create on schema bito_portal_private from portal_ci_offer_executor;
revoke all on function bito_portal_private.runtime_v1_locked_page(text,text,text,uuid,integer) from public,anon,authenticated,service_role,portal_ci_agreement_user;
grant execute on function bito_portal_private.runtime_v1_locked_page(text,text,text,uuid,integer),
 bito_portal_private.runtime_live_access(text,text,text),
 bito_portal_private.versioned_agreement_status(text,text,uuid,integer,text),
 bito_portal_private.runtime_interest_api(text,text,jsonb),
 bito_portal_private.runtime_bid_api(text,text,jsonb),
 bito_portal_private.runtime_activities(text,text,jsonb)
 to portal_ci_v1_action_executor;

create function bito_portal_private.runtime_v1_action(p_issuer text,p_subject text,p_email text,p_cmd jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $action$
declare act text; p uuid; rev integer; action_kind text; gate text; result jsonb; items jsonb; n integer; next_cursor uuid;
begin
 if p_cmd is null or jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>8192 then raise exception 'invalid_command';end if;
 act:=p_cmd->>'actie';
 if act is null or act not in ('afgeschermd','activiteiten','interesse','interesse_status','bezichtiging','bezichtiging_status','bod','bod_status') then raise exception 'terms_not_available';end if;
 if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'terms_not_available';end if;
 if act='afgeschermd' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>2 or not(p_cmd ?& array['actie','cursor']) then raise exception 'invalid_command';end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]'::jsonb) into items from bito_portal_private.runtime_v1_locked_page(p_issuer,p_subject,p_email,(p_cmd->>'cursor')::uuid,25) x;
  n:=jsonb_array_length(items);if n=25 then next_cursor:=(items->23->>'id')::uuid;items:=items-24;end if;
  return jsonb_build_object('ok',true,'items',items,'nextCursor',next_cursor);
 end if;
 if act='activiteiten' then
  result:=bito_portal_private.runtime_activities(p_issuer,p_subject,p_cmd);
  -- Keep the investor's own historical receipt; never expose stale/legacy
  -- offer titles, links or progress without current versioned permission.
  select coalesce(jsonb_agg(case when x->>'publicatieId' is not null and
   bito_portal_private.versioned_agreement_status(p_issuer,p_subject,(x->>'publicatieId')::uuid,(x->>'revision')::integer,'detail')='toegestaan'
   then x else x||jsonb_build_object('titel',null,'publicatieId',null,'status','ontvangen','bijgewerkt',null) end order by ord),'[]'::jsonb)
   into items from jsonb_array_elements(result->'items') with ordinality as t(x,ord);
  if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'terms_not_available';end if;
  return jsonb_set(result,'{items}',items);
 end if;
 p:=(p_cmd->>'id')::uuid;rev:=(p_cmd->>'revision')::integer;
 action_kind:=case when act in ('bod','bod_status') then 'bod' when act in ('bezichtiging','bezichtiging_status') then 'bezichtiging' else 'interesse' end;
 gate:=bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p,rev,action_kind);
 if gate is distinct from 'toegestaan' and not(gate is not distinct from 'fee_verplicht' and action_kind in ('bod','bezichtiging')) then raise exception 'terms_not_available';end if;
 if action_kind='bod' then result:=bito_portal_private.runtime_bid_api(p_issuer,p_subject,p_cmd);
 else result:=bito_portal_private.runtime_interest_api(p_issuer,p_subject,p_cmd);end if;
 -- A changed legal identity or gate observed during the command causes the
 -- entire transaction to fail, including any underlying CRM registration.
 if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) or
 bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p,rev,action_kind) is distinct from gate then raise exception 'terms_not_available';end if;
 return result;
end $action$;
grant create on schema bito_portal_private to portal_ci_v1_action_executor;
alter function bito_portal_private.runtime_v1_action(text,text,text,jsonb) owner to portal_ci_v1_action_executor;
revoke create on schema bito_portal_private from portal_ci_v1_action_executor;
revoke all on function bito_portal_private.runtime_v1_action(text,text,text,jsonb) from public,anon,authenticated,service_role,portal_ci_agreement_user,portal_ci_offer_reader,portal_ci_v1_offer_reader;
grant execute on function bito_portal_private.runtime_v1_action(text,text,text,jsonb) to portal_ci_v1_action_worker;
do $test$
declare issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1'; sub constant text:='synthetic-verified-source-http'; email constant text:='legal-source@example.invalid'; p jsonb;
begin
 if has_function_privilege('authenticated','bito_portal_private.runtime_v1_action(text,text,text,jsonb)','EXECUTE') or has_function_privilege('portal_ci_v1_action_worker','bito_portal_private.runtime_bid_api(text,text,jsonb)','EXECUTE') or has_function_privilege('portal_ci_v1_action_worker','bito_portal_private.runtime_agreement_api(text,text,jsonb)','EXECUTE') or has_table_privilege('portal_ci_v1_action_worker','public.biedingen','SELECT,INSERT,UPDATE,DELETE') then raise exception 'V1 action role bypass';end if;
 if not bito_portal_private.runtime_live_access(issuer,sub,email) then raise exception 'Missing approved integration account';end if;
 p:=bito_portal_private.runtime_v1_action(issuer,sub,email,'{"actie":"activiteiten","cursor":null,"type":null}');
 if p->>'ok' is distinct from 'true' or jsonb_typeof(p->'items') is distinct from 'array' then raise exception 'Own activity read failed';end if;
 p:=bito_portal_private.runtime_v1_action(issuer,sub,email,'{"actie":"afgeschermd","cursor":null}');
 if p->>'ok' is distinct from 'true' or jsonb_typeof(p->'items') is distinct from 'array' then raise exception 'Locked V1 read failed';end if;
 begin perform bito_portal_private.runtime_v1_action(issuer,sub,'wrong@example.invalid','{"actie":"activiteiten","cursor":null,"type":null}');raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'terms_not_available' then raise;end if;end;
 begin perform bito_portal_private.runtime_v1_action(issuer,sub,email,'{"actie":"bevestigen"}');raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'terms_not_available' then raise;end if;end;
 begin perform bito_portal_private.runtime_v1_action(issuer,sub,email,'{"actie":"bod","id":"00000000-0000-4000-8000-000000000001","revision":1}');raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'terms_not_available' then raise;end if;end;
end $test$;
commit;
