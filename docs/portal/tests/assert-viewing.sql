\set ON_ERROR_STOP on
begin;
do $$
declare e bito_portal_private.interest_events%rowtype; t uuid; p uuid; h jsonb; a constant uuid:='00000000-0000-4000-8000-000000000001'; o constant uuid:='20000000-0000-4000-8000-000000000162';
begin
 select id into strict p from bito_portal_private.publications where object_id=o;
 select * into strict e from bito_portal_private.interest_events where publication_id=p;
 if e.kind<>'bezichtiging' or e.viewing_note is distinct from 'Maandagmiddag' or jsonb_array_length(e.viewing_moments)<>3 then raise exception 'Viewing event failed';end if;
 if not exists(select 1 from public.object_pipeline where id=e.candidate_id and object_id=o and relatie_id=e.relation_id and pipeline_fase='interesse_ontvangen') then raise exception 'Candidate promoted to planned viewing';end if;
 select task_id into strict t from bito_portal_private.interest_followups where event_id=e.id;
 if not exists(select 1 from public.taken where id=t and source_id=e.candidate_id and source_slot='connect_bezichtiging' and titel='Bito Connect: bezichtiging afstemmen' and deadline is null) then raise exception 'Viewing task missing or appointment invented';end if;
 h:=bito_portal_private.runtime_interest_followups(a,jsonb_build_object('actie','interesse_historie','objectId',o,'relatieId',e.relation_id,'cursor',null));
 if h->'items'->0->>'type' is distinct from 'bezichtiging' or h->'items'->0->>'voorkeur' is distinct from 'Maandagmiddag' or h->'items'->0->'momenten' is distinct from e.viewing_moments then raise exception 'Internal viewing projection';end if;
 -- Previously accepted interest on another offer remains separate. Verify
 -- an explicitly disabled fee really permits a viewing before acceptance.
 select id into strict p from bito_portal_private.publications where object_id='20000000-0000-4000-8000-000000000161';
 -- This is a rollback-only test of the gate with fee disabled, not a real policy edit.
 update bito_portal_private.agreement_policies set fee_required=false,fee_text=null,fee_actions='{}' where publication_id=p and revision=7;
 delete from bito_portal_private.agreement_acceptances where publication_id=p and kind='fee';
 h:=bito_portal_private.runtime_interest_api('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved',jsonb_build_object('actie','bezichtiging','id',p,'revision',7,'voorkeur','','momenten',jsonb_build_array(jsonb_build_object('datum',(now() at time zone 'Europe/Amsterdam')::date+7,'tijd','10:00'))));
 if h->>'status' is distinct from 'toegestaan' or h->>'bewijs' is null then raise exception 'Fee off blocks viewing';end if;
 if (select count(*) from public.object_pipeline where object_id='20000000-0000-4000-8000-000000000161' and relatie_id=e.relation_id)<>1 then raise exception 'Duplicate candidate';end if;
 if (select count(*) from public.taken where object_id='20000000-0000-4000-8000-000000000161' and relatie_id=e.relation_id and status='open')<>1 then raise exception 'Duplicate followup';end if;
end $$;
rollback;
select 'PASS: viewing fee gate, preference, candidate scope, task reuse and no automatic booking' as result;
