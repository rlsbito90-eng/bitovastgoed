\set ON_ERROR_STOP on
begin;
do $$
declare h jsonb; e bito_portal_private.interest_events%rowtype; obj uuid; actor constant uuid:='00000000-0000-4000-8000-000000000001'; a uuid;
begin
 select * into strict e from bito_portal_private.interest_events where kind='interesse';
 select object_id into strict obj from bito_portal_private.publications where id=e.publication_id;
 select id into strict a from bito_portal_private.accounts where identity_subject='http-approved';
 h:=bito_portal_private.runtime_interest_followups(actor,jsonb_build_object('actie','voortgang_delen','objectId',obj,'relatieId',e.relation_id,'eventId',e.id,'verwachteVersie',0,'status','in_behandeling'));
 if h->'items'->0->>'gedeeldeStatus' is distinct from 'in_behandeling' or h->'items'->0->>'voortgangVersie' is distinct from '1' then raise exception 'Share failed';end if;
 begin perform bito_portal_private.runtime_interest_followups(actor,jsonb_build_object('actie','voortgang_delen','objectId',obj,'relatieId',e.relation_id,'eventId',e.id,'verwachteVersie',0,'status','afgesloten'));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'publication_revision_conflict' then raise;end if;end;
 begin perform bito_portal_private.runtime_interest_followups(actor,jsonb_build_object('actie','voortgang_delen','objectId',obj,'relatieId','00000000-0000-4000-8000-000000000099','eventId',e.id,'verwachteVersie',1,'status','afgesloten'));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'object_scope_denied' then raise;end if;end;
 h:=bito_portal_private.runtime_activities('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved','{"actie":"activiteiten","cursor":null,"type":"interesse"}');
 if h->'items'->0->>'status' is distinct from 'in_behandeling' then raise exception 'Shared status missing';end if;
 update public.objecten set portal_ci_beschikbaar=false where id=obj;
 h:=bito_portal_private.runtime_activities('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved','{"actie":"activiteiten","cursor":null,"type":"interesse"}');
 if h->'items'->0->>'titel' is not null or h->'items'->0->>'publicatieId' is not null or h->'items'->0->>'status' is distinct from 'ontvangen' or h->'items'->0->>'referentie' is distinct from e.id::text then raise exception 'Revoked object leaked';end if;
 -- Same authenticated subject with changed relation/contact must not inherit receipts.
 update bito_portal_private.accounts set status='opgeschort' where id=a;
 begin perform bito_portal_private.runtime_activities('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved','{"actie":"activiteiten","cursor":null,"type":null}');raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'activity_not_available' then raise;end if;end;
 if has_table_privilege('portal_ci_agreement_user','bito_portal_private.activity_progress','SELECT,INSERT,UPDATE') or has_function_privilege('portal_ci_agreement_user','bito_portal_private.runtime_interest_followups(uuid,jsonb)','EXECUTE') then raise exception 'External write bypass';end if;
end $$;
rollback;
select 'PASS: explicit external progress, optimistic concurrency, scope and revocation' as result;
