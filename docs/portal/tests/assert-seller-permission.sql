\set ON_ERROR_STOP on
begin;
insert into public.objecten(id,label,status,intern_vertrouwelijk) values('20000000-0000-4000-8000-000000000131','fixture','beschikbaar',true);
insert into public.relaties(id,label) values('30000000-0000-4000-8000-000000000131','fixture');
do $$ begin
 if has_table_privilege('portal_ci_consent_writer','bito_portal_private.seller_permissions','SELECT,INSERT,UPDATE') or has_function_privilege('portal_ci_offer_reader','bito_portal_private.register_seller_permission(uuid,uuid,uuid,uuid,text,text,timestamptz,text,text,boolean,boolean,timestamptz,boolean)','EXECUTE') then raise exception 'Consent role boundary';end if;
end $$;
set local role portal_ci_consent_writer;
do $$
declare a constant uuid:='00000000-0000-4000-8000-000000000001';o constant uuid:='20000000-0000-4000-8000-000000000131';r constant uuid:='30000000-0000-4000-8000-000000000131';v uuid; v2 uuid;
begin
 if bito_portal_private.seller_permission_allows(o,null,'besloten','regio',false,false) then raise exception 'Implied consent';end if;
 begin
  perform bito_portal_private.register_seller_permission(a,o,null,r,'email','fixture reference',now(),'geselecteerd','regio',true,false,null,false);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'evidence_required' then raise;end if;end;
 begin
  perform bito_portal_private.register_seller_permission('00000000-0000-4000-8000-000000000003',o,null,r,'email','fixture reference',now(),'geselecteerd','regio',true,false,null,true);
  raise exception 'unexpected_success';
 exception when insufficient_privilege then null;end;
 v:=bito_portal_private.register_seller_permission(a,o,null,r,'email','fixture reference',now(),'geselecteerd','regio',true,false,null,true);
 if not bito_portal_private.seller_permission_allows(o,v,'geselecteerd','regio',true,false) or bito_portal_private.seller_permission_allows(o,v,'besloten','regio',true,false) or bito_portal_private.seller_permission_allows(o,v,'geselecteerd','adres',true,false) or bito_portal_private.seller_permission_allows(o,v,'geselecteerd','regio',true,true) or bito_portal_private.seller_permission_allows(o,v,'geselecteerd','regio',null,false) then raise exception 'Permission scope failed';end if;
 begin
  perform bito_portal_private.register_seller_permission(a,o,null,r,'email','fixture reference 2',now(),'geselecteerd','regio',true,false,null,true);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'consent_revision_conflict' then raise;end if;end;
 v2:=bito_portal_private.register_seller_permission(a,o,v,r,'overeenkomst','fixture replacement',now(),'vertrouwelijk','verborgen',false,false,null,true);
 if bito_portal_private.seller_permission_allows(o,v,'geselecteerd','regio',true,false) or not bito_portal_private.seller_permission_allows(o,v2,'vertrouwelijk','verborgen',false,false) then raise exception 'Version replacement failed';end if;
 perform bito_portal_private.revoke_seller_permission(a,o,v2,'fixture withdrawal');
 if bito_portal_private.seller_permission_allows(o,v2,'vertrouwelijk','verborgen',false,false) then raise exception 'Revocation failed';end if;
end $$;
reset role;
do $$ begin
 if (select count(*) from bito_portal_private.seller_permissions where object_id='20000000-0000-4000-8000-000000000131' and revoked_at is not null and revoked_by is not null)<>2 then raise exception 'History lost';end if;
end $$;
rollback;
select 'PASS: explicit versioned seller permission, scope limits, actor and withdrawal' as result;
