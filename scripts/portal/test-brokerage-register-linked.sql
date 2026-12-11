set local role bito_review_brokerage_read_transport;
do $test$
declare a uuid:='00000000-0000-4000-8000-000000000001';o uuid:='00000000-0000-4000-8000-000000000010';
 d uuid:='00000000-0000-4000-8000-000000000030';b uuid:='00000000-0000-4000-8000-000000000040';
 p uuid:='00000000-0000-4000-8000-000000000020';partner uuid:='00000000-0000-4000-8000-000000000021';s uuid:='00000000-0000-4000-8000-000000000050';r jsonb;
begin
 r:=bito_portal_private.review_brokerage_linked(a,'deal',d,o,null);
 if jsonb_array_length(r)<>1 or r->0->>'id'<>s::text or r->0->>'deal_id'<>d::text or r->0->>'revision'<>'3' or r->0 ? 'exact_terms' then raise exception 'Deal scope mismatch';end if;
 r:=bito_portal_private.review_brokerage_linked(a,'bod',b,o,null);
 if jsonb_array_length(r)<>1 or r->0->>'bid_id'<>b::text then raise exception 'Bid scope mismatch';end if;
 r:=bito_portal_private.review_brokerage_linked(a,'relatie',p,null,null);
 if jsonb_array_length(r)<>1 or r->0->>'payer_id'<>p::text or r->0->>'partner_share_bp' is not null then raise exception 'Payer scope mismatch';end if;
 r:=bito_portal_private.review_brokerage_linked(a,'relatie',partner,null,null);
 if jsonb_array_length(r)<>1 or r->0->>'partner_share_bp'<>'5000' or r->0->>'id'<>s::text then raise exception 'Partner scope mismatch';end if;
 if jsonb_array_length(bito_portal_private.review_brokerage_linked(a,'deal',d,o,s))<>0 then raise exception 'Cursor mismatch';end if;
 begin perform bito_portal_private.review_brokerage_linked(a,'deal',d,'00000000-0000-4000-8000-000000000011',null);raise exception 'Foreign object accepted';exception when insufficient_privilege then null;end;
 begin perform bito_portal_private.review_brokerage_linked('00000000-0000-4000-8000-000000000002','relatie',p,null,null);raise exception 'Nonadmin accepted';exception when insufficient_privilege then null;end;
end $test$;
reset role;
set local role bito_review_brokerage_write_transport;
do $test$ begin
 begin perform bito_portal_private.review_brokerage_linked('00000000-0000-4000-8000-000000000001','relatie','00000000-0000-4000-8000-000000000020',null,null);raise exception 'Write transport can read linked';exception when insufficient_privilege then null;end;
end $test$;
reset role;
do $acl$ begin
 if exists(select 1 from pg_roles where rolname in ('anon','authenticated','service_role') and has_function_privilege(oid,'bito_portal_private.review_brokerage_linked(uuid,text,uuid,uuid,uuid)','EXECUTE')) then raise exception 'Unexpected linked execute';end if;
end $acl$;
select 'BROKERAGE_LINKED_PROJECTIONS_PASS' as result;
