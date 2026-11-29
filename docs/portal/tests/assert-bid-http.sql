\set ON_ERROR_STOP on
do $$
declare p uuid; obj constant uuid:='20000000-0000-4000-8000-000000000163';
begin
 select id into strict p from bito_portal_private.publications where object_id=obj;
 if (select count(*) from public.biedingen where object_id=obj)<>2 then raise exception 'Wrong bid count';end if;
 if (select count(*) from public.object_pipeline where object_id=obj and pipeline_fase='indicatieve_bieding')<>1 then raise exception 'Wrong candidate count';end if;
 if (select count(*) from public.taken where object_id=obj and source_slot='connect_bod' and status='open')<>1 then raise exception 'Wrong task count';end if;
 if (select count(*) from bito_portal_private.bid_receipts where publication_id=p)<>2 then raise exception 'Wrong receipt count';end if;
 if (select count(*) from public.bieding_audit_events where object_id=obj and operation='INSERT')<>2 then raise exception 'Wrong audit count';end if;
 if exists(select 1 from public.biedingen where object_id=obj and (status<>'ontvangen' or deal_id is not null)) then raise exception 'Auto acceptance';end if;
end $$;
select 'PASS: verified external HTTP bid submission with central rows and shared candidate/task' as result;
