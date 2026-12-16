-- Exact CRM production target; prepare external identity binding without
-- enabling registration or creating any external or CRM identity.
-- Default rollback. Do not change any other setting, policy or role.
do $issuer$
declare
 mode text:=coalesce(nullif(current_setting('bito.connect_issuer_mode',true),''),'rollback');
 expected constant text:='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1';
 previous_hash text; affected int; result text;
begin
 if mode not in ('rollback','install') or current_user<>'postgres' or session_user<>'postgres'
 or current_setting('bito.connect_target_project',true) is distinct from 'vyjocdlwfxrblusfngfq'
 or not exists(select 1 from seller_v3_review.pilot_control where singleton and staging_ref='vyjocdlwfxrblusfngfq' and external_issuer=expected and not runtime_enabled)
 or (select count(*) from bito_portal_private.settings)<>1
 or exists(select 1 from bito_portal_private.accounts)
 or exists(select 1 from seller_v3_review.accounts)
 or exists(select 1 from pg_roles where rolname like 'bito_v3_%' and rolcanlogin)
 or bito_portal_private.pilot_legal_refs() is null
 then raise exception 'Closed issuer prerequisites failed'; end if;
 select md5((to_jsonb(s)-'external_issuer')::text) into strict previous_hash
 from bito_portal_private.settings s where singleton and not enabled and external_issuer is null for update;
 begin
  update bito_portal_private.settings set external_issuer=expected where singleton and not enabled and external_issuer is null;
  get diagnostics affected=row_count;
  if affected<>1 or not exists(select 1 from bito_portal_private.settings s where singleton and not enabled and external_issuer=expected and md5((to_jsonb(s)-'external_issuer')::text)=previous_hash)
  or bito_portal_private.runtime_production_activation(expected) is distinct from false
  or seller_v3_review.pilot_open() is distinct from false
  then raise exception 'Issuer setup must remain closed';end if;
  if mode='rollback' then raise exception using errcode='PZ020',message='Intentional issuer rollback';end if;
  result:='SEALED_CONFIGURED';
 exception when sqlstate 'PZ020' then result:='PASS_ROLLED_BACK';
 end;
 if mode='rollback' and not exists(select 1 from bito_portal_private.settings where singleton and not enabled and external_issuer is null) then raise exception 'Issuer rollback failed';end if;
 perform set_config('bito.connect_issuer_result',result,true);
end $issuer$;
select current_setting('bito.connect_issuer_result',true) as result;
