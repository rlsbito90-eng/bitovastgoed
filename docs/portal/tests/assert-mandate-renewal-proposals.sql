\set ON_ERROR_STOP on
begin;
insert into public.relaties(id,label) values('30000000-0000-4000-8000-000000000194','Renewal proposal fixture'),('30000000-0000-4000-8000-000000000195','Other party fixture');
insert into public.objecten(id,label,status,portal_ci_beschikbaar,verkoper_relatie_id) values('20000000-0000-4000-8000-000000000194','Renewal object fixture','beschikbaar',true,'30000000-0000-4000-8000-000000000194');
insert into public.relatie_contactpersonen(id,relatie_id,label,email) values
 ('40000000-0000-4000-8000-000000000194','30000000-0000-4000-8000-000000000194','Seller fixture','renewal@example.invalid'),
 ('40000000-0000-4000-8000-000000000195','30000000-0000-4000-8000-000000000195','Other fixture','other@example.invalid');
do $$
declare a constant uuid:='00000000-0000-4000-8000-000000000001';o constant uuid:='20000000-0000-4000-8000-000000000194';r constant uuid:='30000000-0000-4000-8000-000000000194';c constant uuid:='40000000-0000-4000-8000-000000000194';s uuid;m uuid;v jsonb;end_before timestamptz; expected_end timestamptz;
begin
 s:=bito_portal_private.register_seller_permission(a,o,null,r,'overeenkomst','fixture permission',now(),'besloten','regio',false,false,null,true);
 m:=bito_portal_private.register_exclusive_mandate(a,o,null,s,'publicatie',45,12,now(),now()+interval '14 days','fixture exact terms','fixture exceptions','fixture proof',true);
 begin perform bito_portal_private.prepare_mandate_renewal(a,o,m,c,45);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'active_mandate_required' then raise;end if;end;
 end_before:=now()+interval '3 days';
 update bito_portal_private.exclusive_mandates set first_release_at=now()-interval '42 days',ends_at=end_before where id=m;
 expected_end:=((end_before at time zone 'Europe/Amsterdam')+interval '45 days') at time zone 'Europe/Amsterdam';
 begin perform bito_portal_private.prepare_mandate_renewal(a,o,m,'40000000-0000-4000-8000-000000000195',45);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'party_not_available' then raise;end if;end;
 v:=bito_portal_private.prepare_mandate_renewal(a,o,m,c,45);
 if v->>'status' is distinct from 'voorbereid' or (v->'voorwaarden'->>'start')::timestamptz is distinct from end_before or (v->'voorwaarden'->>'einde')::timestamptz is distinct from expected_end or (v->>'geldigTot')::timestamptz is distinct from end_before or v->'voorwaarden'->>'tekst' is distinct from 'fixture exact terms' then raise exception 'Wrong immutable renewal snapshot';end if;
 if bito_portal_private.prepare_mandate_renewal(a,o,m,c,45) is distinct from v then raise exception 'Duplicate proposal';end if;
 begin perform bito_portal_private.prepare_mandate_renewal(a,o,m,c,60);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'active_renewal_proposal_exists' then raise;end if;end;
 if (select ends_at from bito_portal_private.exclusive_mandates where id=m) is distinct from end_before or (select count(*) from bito_portal_private.exclusive_mandates where object_id=o)<>1 then raise exception 'Proposal modified active agreement';end if;
 if has_function_privilege('portal_ci_mandate_link_user','bito_portal_private.prepare_mandate_renewal(uuid,uuid,uuid,uuid,integer)','EXECUTE') or has_table_privilege('portal_ci_internal_publication','bito_portal_private.mandate_renewal_proposals','UPDATE') then raise exception 'Renewal permission boundary';end if;
end $$;
rollback;
select 'PASS: exact consecutive dates, immutable terms, idempotent preparation and no implicit renewal' as result;
