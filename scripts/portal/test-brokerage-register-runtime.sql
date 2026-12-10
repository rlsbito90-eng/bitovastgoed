-- Exercise actual restricted transport, not postgres as effective caller.
set local role bito_review_brokerage_write_transport;
do $test$
declare a uuid:='00000000-0000-4000-8000-000000000001';u uuid:='00000000-0000-4000-8000-000000000002';
o uuid:='00000000-0000-4000-8000-000000000010';p uuid:='00000000-0000-4000-8000-000000000022';
payload jsonb:='{"status":"concept","basis_kind":"vast_bedrag","basis_cents":null,"basis_description":"Fictieve vaste fee","rate_bp":null,"fixed_cents":2500000,"bito_share_bp":10000,"partner_allocations":[],"bid_id":null,"deal_id":null,"exact_terms":"Exacte fictieve tekst","evidence_reference":null,"change_reason":"Nieuw"}';
sid uuid; r jsonb;
begin
 begin perform bito_portal_private.review_brokerage_append(u,o,null,p,'verkoper',0,payload);raise exception 'Nonadmin write accepted';exception when insufficient_privilege then null;end;
 r:=bito_portal_private.review_brokerage_append(a,o,null,p,'verkoper',0,payload);sid:=(r->>'streamId')::uuid;
 if r->>'revision'<>'1' then raise exception 'Wrong revision';end if;
 begin perform bito_portal_private.review_brokerage_append(a,o,sid,p,'verkoper',0,payload);raise exception 'Stale revision accepted';exception when serialization_failure then null;end;
 begin perform bito_portal_private.review_brokerage_append(a,'00000000-0000-4000-8000-000000000011',sid,p,'verkoper',1,payload);raise exception 'Cross-object write accepted';exception when insufficient_privilege then null;end;
 begin perform bito_portal_private.review_brokerage_append(a,o,sid,p,'verkoper',1,payload||'{"created_by":"forged"}');raise exception 'Unexpected field accepted';exception when invalid_parameter_value then null;end;
 begin perform bito_portal_private.review_brokerage_list(a,o,null);raise exception 'Write transport can list';exception when insufficient_privilege then null;end;
 r:=bito_portal_private.review_brokerage_append(a,o,sid,p,'verkoper',1,payload||'{"status":"voorgesteld"}');
 r:=bito_portal_private.review_brokerage_append(a,o,sid,p,'verkoper',2,payload||'{"status":"akkoord_gecontroleerd","evidence_reference":"Fictief bewijs"}');
 if r->>'revision'<>'3' then raise exception 'Wrong checked revision';end if;
 begin perform bito_portal_private.review_brokerage_append(a,o,sid,p,'verkoper',3,payload);raise exception 'Checked agreement changed';exception when object_not_in_prerequisite_state then null;end;
 perform set_config('review.brokerage_stream',sid::text,true);
end $test$;
reset role;
set local role bito_review_brokerage_read_transport;
do $test$
declare a uuid:='00000000-0000-4000-8000-000000000001';o uuid:='00000000-0000-4000-8000-000000000010';sid uuid:=current_setting('review.brokerage_stream')::uuid;h jsonb;
begin
 h:=bito_portal_private.review_brokerage_list(a,o,null);if jsonb_array_length(h)<>2 then raise exception 'List mismatch';end if;
 h:=bito_portal_private.review_brokerage_history(a,o,sid,null);if jsonb_array_length(h)<>3 or h->0->>'revision'<>'3' or h->0->>'created_by'<>a::text then raise exception 'History mismatch';end if;
 h:=bito_portal_private.review_brokerage_history(a,o,sid,3);if jsonb_array_length(h)<>2 then raise exception 'History cursor mismatch';end if;
 begin perform bito_portal_private.review_brokerage_history(a,'00000000-0000-4000-8000-000000000011',sid,null);raise exception 'Cross-object history accepted';exception when insufficient_privilege then null;end;
 begin perform bito_portal_private.review_brokerage_list('00000000-0000-4000-8000-000000000002',o,null);raise exception 'Nonadmin read accepted';exception when insufficient_privilege then null;end;
 begin perform bito_portal_private.review_brokerage_append(a,o,sid,null,'verkoper',3,'{}');raise exception 'Read transport can write';exception when insufficient_privilege then null;end;
 begin perform count(*) from bito_portal_private.brokerage_revisions;raise exception 'Direct table read accepted';exception when insufficient_privilege then null;end;
end $test$;
reset role;
do $acl$ begin
 if exists(select 1 from pg_roles where rolname in ('anon','authenticated','service_role','bito_review_brokerage_read_transport','bito_review_brokerage_write_transport') and (has_table_privilege(oid,'bito_portal_private.brokerage_revisions','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') or has_table_privilege(oid,'bito_portal_private.brokerage_streams','SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))) then raise exception 'Unexpected table privilege';end if;
 if exists(select 1 from pg_roles where rolname like 'bito_review_brokerage_%' and (rolcanlogin or rolsuper or rolbypassrls or has_schema_privilege(oid,'bito_portal_private','CREATE') or has_table_privilege(oid,'bito_portal_private.brokerage_revisions','UPDATE,DELETE,TRUNCATE') or has_table_privilege(oid,'bito_portal_private.brokerage_streams','UPDATE,DELETE,TRUNCATE'))) then raise exception 'Unexpected role privilege';end if;
end $acl$;
select 'BROKERAGE_SCOPED_TRANSPORT_PASS' as result;
