do $test$
declare s uuid:='00000000-0000-4000-8000-000000000050'; a uuid:='00000000-0000-4000-8000-000000000001';
o uuid:='00000000-0000-4000-8000-000000000010';p uuid:='00000000-0000-4000-8000-000000000020';d uuid:='00000000-0000-4000-8000-000000000030';b uuid:='00000000-0000-4000-8000-000000000040';
alloc jsonb:='[{"relationId":"00000000-0000-4000-8000-000000000021","shareBp":5000}]';
begin
 insert into bito_portal_private.brokerage_streams(id,object_id,payer_id,payer_side,created_by) values(s,o,p,'koper',a);
 begin insert into bito_portal_private.brokerage_streams(object_id,payer_id,payer_side,created_by) values(o,p,'koper',a);raise exception 'Duplicate stream accepted';exception when unique_violation then null;end;
 insert into bito_portal_private.brokerage_revisions(stream_id,revision,status,basis_kind,basis_cents,basis_description,rate_bp,bito_share_bp,partner_allocations,bid_id,deal_id,exact_terms,change_reason,created_by)
 values(s,1,'concept','bod',250000000,'Fictief bod',150,5000,alloc,b,d,'Fictieve tekst','Nieuwe afspraak',a);
 if (select gross_cents from bito_portal_private.brokerage_revisions where stream_id=s and revision=1)<>3750000 then raise exception 'Wrong gross cents';end if;
 begin
 insert into bito_portal_private.brokerage_revisions(stream_id,revision,status,basis_kind,basis_cents,basis_description,rate_bp,bito_share_bp,partner_allocations,bid_id,deal_id,change_reason,created_by)
 values(s,2,'concept','bod',250000000,'Fictief bod',150,6000,alloc,b,d,'Invalid allocation',a);
 raise exception 'Invalid allocation accepted';exception when check_violation then null;end;
 begin
 insert into bito_portal_private.brokerage_revisions(stream_id,revision,status,basis_kind,basis_cents,basis_description,rate_bp,bito_share_bp,bid_id,deal_id,change_reason,created_by)
 values(s,2,'concept','bod',250000000,'Fictief bod',150,10000,b,'00000000-0000-4000-8000-000000000031','Wrong deal',a);
 raise exception 'Cross-object deal accepted';exception when check_violation then null;end;
 begin update bito_portal_private.brokerage_revisions set rate_bp=100 where stream_id=s;raise exception 'History mutated';exception when object_not_in_prerequisite_state then null;end;
 insert into bito_portal_private.brokerage_revisions(stream_id,revision,status,basis_kind,basis_cents,basis_description,rate_bp,bito_share_bp,partner_allocations,bid_id,deal_id,exact_terms,change_reason,created_by)
 values(s,2,'voorgesteld','bod',250000000,'Fictief bod',150,5000,alloc,b,d,'Fictieve tekst','Voorstel',a);
 begin
 insert into bito_portal_private.brokerage_revisions(stream_id,revision,status,basis_kind,basis_cents,basis_description,rate_bp,bito_share_bp,partner_allocations,bid_id,deal_id,exact_terms,evidence_reference,change_reason,created_by)
 values(s,3,'akkoord_gecontroleerd','bod',250000000,'Fictief bod',200,5000,alloc,b,d,'Fictieve tekst','Test bewijs','Onjuist akkoord',a);
 raise exception 'Changed proposal accepted';exception when check_violation then null;end;
 insert into bito_portal_private.brokerage_revisions(stream_id,revision,status,basis_kind,basis_cents,basis_description,rate_bp,bito_share_bp,partner_allocations,bid_id,deal_id,exact_terms,evidence_reference,change_reason,created_by)
 values(s,3,'akkoord_gecontroleerd','bod',250000000,'Fictief bod',150,5000,alloc,b,d,'Fictieve tekst','Test bewijs','Gecontroleerd',a);
 if (select count(*) from bito_portal_private.brokerage_revisions where stream_id=s)<>3 then raise exception 'History missing';end if;
 if exists(select 1 from pg_roles where rolname in ('anon','authenticated','service_role') and (has_table_privilege(oid,'bito_portal_private.brokerage_streams','SELECT,INSERT,UPDATE,DELETE') or has_table_privilege(oid,'bito_portal_private.brokerage_revisions','SELECT,INSERT,UPDATE,DELETE') or has_function_privilege(oid,'bito_portal_private.check_brokerage_revision()','EXECUTE'))) then raise exception 'Unexpected runtime rights';end if;
 if (select count(*) from pg_class where oid in ('bito_portal_private.brokerage_streams'::regclass,'bito_portal_private.brokerage_revisions'::regclass) and relrowsecurity and relforcerowsecurity)<>2 then raise exception 'RLS missing';end if;
end $test$;
select 'BROKERAGE_REGISTER_DISPOSABLE_PASS' as result;
