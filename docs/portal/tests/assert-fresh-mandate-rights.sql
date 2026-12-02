-- Review only. A received seller signature is not approved authority.
create role portal_ci_fresh_mandate_executor nologin noinherit nobypassrls;
create role portal_ci_fresh_mandate_ingress nologin noinherit nobypassrls;
create role portal_ci_fresh_seller_executor nologin noinherit nobypassrls;
create role portal_ci_fresh_seller_ingress nologin noinherit nobypassrls;
grant usage on schema bito_portal_private to portal_ci_fresh_mandate_executor,portal_ci_fresh_mandate_ingress,portal_ci_fresh_seller_executor,portal_ci_fresh_seller_ingress;
grant usage on schema public to portal_ci_fresh_mandate_executor,portal_ci_fresh_seller_executor;
grant select(user_id,role) on public.user_roles to portal_ci_fresh_mandate_executor;
grant select(id,status,is_archived,soft_deleted_at,eigenaar_relatie_id,verkoper_relatie_id,aanbieder_relatie_id) on public.objecten to portal_ci_fresh_mandate_executor,portal_ci_fresh_seller_executor;
grant select(id,soft_deleted_at) on public.relaties to portal_ci_fresh_mandate_executor,portal_ci_fresh_seller_executor;
grant select(bedrijfsnaam) on public.relaties to portal_ci_fresh_mandate_executor,portal_ci_fresh_seller_executor;
grant select(id,relatie_id,email) on public.relatie_contactpersonen to portal_ci_fresh_mandate_executor,portal_ci_fresh_seller_executor;
-- Invite listing reads the explicit fields below; no CRM contact notes.
grant select(naam) on public.relatie_contactpersonen to portal_ci_fresh_mandate_executor,portal_ci_fresh_seller_executor;
grant select on bito_portal_private.publications,bito_portal_private.seller_permissions,bito_portal_private.exclusive_mandates,bito_portal_private.mandate_invites to portal_ci_fresh_mandate_executor;
grant select on bito_portal_private.mandate_invites to portal_ci_fresh_seller_executor;
grant update(id) on bito_portal_private.publications to portal_ci_fresh_mandate_executor;
grant insert(object_id,party_id,channel,evidence_ref,confirmed_at,registered_by,audience,location_scope,allow_images,allow_documents,expires_at),update(revoked_at,revoked_by,revoke_reason) on bito_portal_private.seller_permissions to portal_ci_fresh_mandate_executor;
grant insert(object_id,permission_id,party_id,scope,duration_days,tail_months,agreed_at,publish_by,terms,terms_hash,exceptions,evidence_ref,registered_by,start_mode,contract_start_at,ends_at),update(revoked_at,revoked_by,revoke_reason) on bito_portal_private.exclusive_mandates to portal_ci_fresh_mandate_executor;
grant insert(object_id,party_id,contact_id,recipient_email,expected_mandate,token_hash,snapshot,terms_hash,created_by,expires_at),update(revoked_at,revoked_by,mandate_id,reviewed_by,reviewed_at) on bito_portal_private.mandate_invites to portal_ci_fresh_mandate_executor;
grant update(accepted_at,signer_name) on bito_portal_private.mandate_invites to portal_ci_fresh_seller_executor;
do $policies$
declare t text;
begin
 foreach t in array array['objecten','relaties','relatie_contactpersonen'] loop
  execute format('create policy fresh_mandate_source on public.%I for select to portal_ci_fresh_mandate_executor,portal_ci_fresh_seller_executor using(true)',t);
 end loop;
 foreach t in array array['publications','seller_permissions','exclusive_mandates','mandate_invites'] loop
  execute format('create policy fresh_mandate_read on bito_portal_private.%I for select to portal_ci_fresh_mandate_executor using(true)',t);
 end loop;
 foreach t in array array['mandate_invites'] loop
  execute format('create policy fresh_seller_read on bito_portal_private.%I for select to portal_ci_fresh_seller_executor using(true)',t);
 end loop;
 foreach t in array array['seller_permissions','exclusive_mandates','mandate_invites'] loop
  execute format('create policy fresh_mandate_insert on bito_portal_private.%I for insert to portal_ci_fresh_mandate_executor with check(true)',t);
  execute format('create policy fresh_mandate_update on bito_portal_private.%I for update to portal_ci_fresh_mandate_executor using(true) with check(true)',t);
 end loop;
end $policies$;
create policy fresh_mandate_lock on bito_portal_private.publications for update to portal_ci_fresh_mandate_executor using(true) with check(false);
create policy fresh_seller_accept on bito_portal_private.mandate_invites for update to portal_ci_fresh_seller_executor using(true) with check(true);
grant execute on function bito_portal_private.crm_object_available(uuid),bito_portal_private.invite_contact_valid(uuid,uuid,uuid,text) to portal_ci_fresh_mandate_executor,portal_ci_fresh_seller_executor;
grant execute on function bito_portal_private.register_seller_permission(uuid,uuid,uuid,uuid,text,text,timestamptz,text,text,boolean,boolean,timestamptz,boolean),bito_portal_private.register_exclusive_mandate(uuid,uuid,uuid,uuid,text,integer,integer,timestamptz,timestamptz,text,text,text,boolean,text,date),bito_portal_private.revoke_exclusive_mandate(uuid,uuid,uuid,text),bito_portal_private.resolve_initial_mandate_period(text,integer,timestamptz,date,timestamptz) to portal_ci_fresh_mandate_executor;
-- Revocation uses the already isolated publication executor for pause, not
-- a broad publication write grant to the mandate executor.
grant create on schema bito_portal_private to portal_ci_fresh_publication_executor;
alter function bito_portal_private.runtime_mandate_pause(uuid,uuid,integer) owner to portal_ci_fresh_publication_executor;
alter function bito_portal_private.runtime_mandate_pause(uuid,uuid,integer) security definer;
revoke create on schema bito_portal_private from portal_ci_fresh_publication_executor;
grant execute on function bito_portal_private.runtime_mandate_pause(uuid,uuid,integer) to portal_ci_fresh_mandate_executor;
grant create on schema bito_portal_private to portal_ci_fresh_mandate_executor,portal_ci_fresh_seller_executor;
do $owners$
declare f regprocedure;
begin
 foreach f in array array['bito_portal_private.runtime_mandate_command(uuid,uuid,jsonb)'::regprocedure,'bito_portal_private.runtime_mandate_invites(uuid,jsonb,text)'::regprocedure,'bito_portal_private.exclusive_mandate_status(uuid)'::regprocedure,'bito_portal_private.exclusive_mandate_parties(uuid)'::regprocedure] loop
  execute format('alter function %s owner to portal_ci_fresh_mandate_executor',f);
  execute format('alter function %s security definer',f);
  execute format('grant execute on function %s to portal_ci_fresh_mandate_ingress',f);
 end loop;
end $owners$;
alter function bito_portal_private.runtime_seller_mandate_link(text,jsonb) owner to portal_ci_fresh_seller_executor;
alter function bito_portal_private.runtime_seller_mandate_link(text,jsonb) security definer;
grant execute on function bito_portal_private.runtime_seller_mandate_link(text,jsonb) to portal_ci_fresh_seller_ingress;
revoke create on schema bito_portal_private from portal_ci_fresh_mandate_executor,portal_ci_fresh_seller_executor;
-- Separate mandate task worker; cannot write candidate follow-up or commercial records.
grant select,insert on bito_portal_private.mandate_renewal_proposals to portal_ci_fresh_mandate_executor;
create policy fresh_mandate_proposal_read on bito_portal_private.mandate_renewal_proposals for select to portal_ci_fresh_mandate_executor using(true);
create policy fresh_mandate_proposal_insert on bito_portal_private.mandate_renewal_proposals for insert to portal_ci_fresh_mandate_executor with check(true);
grant update(accepted_at,reviewed_at,reviewed_by,evidence_ref,evidence_channel,activated_at,activated_mandate_id) on bito_portal_private.mandate_renewal_proposals to portal_ci_fresh_mandate_executor;
create policy fresh_mandate_proposal_update on bito_portal_private.mandate_renewal_proposals for update to portal_ci_fresh_mandate_executor using(true) with check(true);
grant execute on function bito_portal_private.prepare_mandate_renewal(uuid,uuid,uuid,uuid,integer,date) to portal_ci_fresh_mandate_executor;
grant create on schema bito_portal_private to portal_ci_fresh_mandate_executor;
alter function bito_portal_private.runtime_mandate_renewal(uuid,uuid,jsonb) owner to portal_ci_fresh_mandate_executor;
alter function bito_portal_private.runtime_mandate_renewal(uuid,uuid,jsonb) security definer;
alter function bito_portal_private.runtime_mandate_renewal_list(uuid,uuid) owner to portal_ci_fresh_mandate_executor;
alter function bito_portal_private.runtime_mandate_renewal_list(uuid,uuid) security definer;
revoke create on schema bito_portal_private from portal_ci_fresh_mandate_executor;
grant execute on function bito_portal_private.runtime_mandate_renewal(uuid,uuid,jsonb),bito_portal_private.runtime_mandate_renewal_list(uuid,uuid) to portal_ci_fresh_mandate_ingress;
grant create on schema bito_portal_private to portal_ci_fresh_mandate_executor;
alter function bito_portal_private.prepare_mandate_renewal(uuid,uuid,uuid,uuid,integer,date) owner to portal_ci_fresh_mandate_executor;
alter function bito_portal_private.prepare_mandate_renewal(uuid,uuid,uuid,uuid,integer,date) security definer;
revoke create on schema bito_portal_private from portal_ci_fresh_mandate_executor;
grant execute on function bito_portal_private.prepare_mandate_renewal(uuid,uuid,uuid,uuid,integer,date) to portal_ci_fresh_mandate_ingress;
create role portal_ci_fresh_mandate_task_executor nologin noinherit nobypassrls;
create role portal_ci_fresh_mandate_task_ingress nologin noinherit nobypassrls;
grant usage on schema public,bito_portal_private to portal_ci_fresh_mandate_task_executor;
grant usage on schema bito_portal_private to portal_ci_fresh_mandate_task_ingress;
grant select on bito_portal_private.exclusive_mandates,bito_portal_private.seller_permissions to portal_ci_fresh_mandate_task_executor;
grant select(user_id,role) on public.user_roles to portal_ci_fresh_mandate_task_executor;
grant select(id,soft_deleted_at) on public.relaties to portal_ci_fresh_mandate_task_executor;
grant select(id,status,is_archived,soft_deleted_at,eigenaar_relatie_id,verkoper_relatie_id,aanbieder_relatie_id) on public.objecten to portal_ci_fresh_mandate_task_executor;
grant select on public.taken to portal_ci_fresh_mandate_task_executor;
grant insert(owner_user_id,titel,type_taak,prioriteit,status,object_id,relatie_id,source_kind,source_id,source_slot,deadline),update(prioriteit,status) on public.taken to portal_ci_fresh_mandate_task_executor;
create policy fresh_mandate_task_read on bito_portal_private.exclusive_mandates for select to portal_ci_fresh_mandate_task_executor using(true);
create policy fresh_mandate_task_permission on bito_portal_private.seller_permissions for select to portal_ci_fresh_mandate_task_executor using(true);
create policy fresh_mandate_task_object on public.objecten for select to portal_ci_fresh_mandate_task_executor using(true);
create policy fresh_mandate_task_relation on public.relaties for select to portal_ci_fresh_mandate_task_executor using(true);
create policy fresh_mandate_task_scope on public.taken for select to portal_ci_fresh_mandate_task_executor using(source_kind='connect_mandaat');
create policy fresh_mandate_task_insert on public.taken for insert to portal_ci_fresh_mandate_task_executor with check(source_kind='connect_mandaat' and source_slot in ('mandaat_voorbereiding','mandaat_verlenging'));
create policy fresh_mandate_task_update on public.taken for update to portal_ci_fresh_mandate_task_executor using(source_kind='connect_mandaat') with check(source_kind='connect_mandaat');
grant execute on function bito_portal_private.crm_object_available(uuid),bito_portal_private.sync_mandate_preparation_task(uuid),bito_portal_private.sync_mandate_renewal_task(uuid) to portal_ci_fresh_mandate_task_executor;
grant create on schema bito_portal_private to portal_ci_fresh_mandate_task_executor;
alter function bito_portal_private.sweep_mandate_renewal_tasks(uuid,integer) owner to portal_ci_fresh_mandate_task_executor;
alter function bito_portal_private.sweep_mandate_renewal_tasks(uuid,integer) security definer;
revoke create on schema bito_portal_private from portal_ci_fresh_mandate_task_executor;
grant execute on function bito_portal_private.sweep_mandate_renewal_tasks(uuid,integer) to portal_ci_fresh_mandate_task_ingress;
update public.objecten set verkoper_relatie_id='00000000-0000-4000-8000-000000000010' where id='00000000-0000-4000-8000-000000000013';
set local role portal_ci_fresh_mandate_ingress;
do $invite$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; obj uuid:='00000000-0000-4000-8000-000000000013'; rel uuid:='00000000-0000-4000-8000-000000000010'; contact uuid:=current_setting('bito.fresh_lifecycle_contact')::uuid; result jsonb; cmd jsonb;
begin
 cmd:=jsonb_build_object('actie','uitnodigen','objectId',obj,'partijId',rel,'contactId',contact,'expectedMandate',null,'gecontroleerd',true,'voorwaarden',jsonb_build_object('object','Synthetic mandate','vorm','publicatie','dagen',45,'nawerkingMaanden',12,'uiterlijkPubliceren',null,'tekst','Synthetic publication authority','uitzonderingen','','niveau','besloten','locatie','regio','media',jsonb_build_object('fotos',false,'documenten',false)));
 result:=bito_portal_private.runtime_mandate_invites(actor,cmd,repeat('a',64));
 if result->'uitnodigingen'->0->>'status' is distinct from 'open' or bito_portal_private.exclusive_mandate_status(obj)->>'status' is distinct from 'ontbreekt' then raise exception 'Invite implicitly created authority';end if;
 perform set_config('bito.fresh_invite_id',result->'uitnodigingen'->0->>'id',true);
 begin
  perform bito_portal_private.runtime_mandate_invites(actor,cmd,repeat('b',64));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'active_invite_exists' then raise;end if;end;
end $invite$;
reset role;
-- Investor-contact access is blocked temporarily; seller authority is still independently reviewed.
insert into bito_portal_private.contact_access_events(relation_id,contact_id,revision,blocked,actor_id,reason)
select '00000000-0000-4000-8000-000000000010',current_setting('bito.fresh_lifecycle_contact')::uuid,coalesce(max(revision),0)+1,true,'00000000-0000-4000-8000-000000000001','Synthetic investor-only block'
from bito_portal_private.contact_access_events where relation_id='00000000-0000-4000-8000-000000000010' and contact_id=current_setting('bito.fresh_lifecycle_contact')::uuid;
set local role portal_ci_fresh_seller_ingress;
do $seller$
declare result jsonb; cmd jsonb; hash text;
begin
 result:=bito_portal_private.runtime_seller_mandate_link(repeat('a',64),'{"actie":"lezen"}');
 hash:=result->>'hash';
 cmd:=jsonb_build_object('actie','bevestigen','naam','Synthetic seller','bevoegd',true,'akkoord',true,'hash',hash);
 begin
  perform bito_portal_private.runtime_seller_mandate_link(repeat('b',64),cmd);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'link_not_available' then raise;end if;end;
 result:=bito_portal_private.runtime_seller_mandate_link(repeat('a',64),cmd);
 if result->>'status' is distinct from 'ontvangen' or result->>'bewijs' is distinct from current_setting('bito.fresh_invite_id') or bito_portal_private.runtime_seller_mandate_link(repeat('a',64),cmd)->>'bewijs' is distinct from result->>'bewijs' then raise exception 'Seller acceptance replay failed';end if;
 perform set_config('bito.fresh_invite_hash',hash,true);
 if has_table_privilege(current_user,'bito_portal_private.mandate_invites','SELECT') or has_function_privilege(current_user,'bito_portal_private.runtime_mandate_invites(uuid,jsonb,text)','EXECUTE') then raise exception 'Seller ingress bypass';end if;
end $seller$;
reset role;
insert into bito_portal_private.contact_access_events(relation_id,contact_id,revision,blocked,actor_id,reason)
select '00000000-0000-4000-8000-000000000010',current_setting('bito.fresh_lifecycle_contact')::uuid,coalesce(max(revision),0)+1,false,'00000000-0000-4000-8000-000000000001','Synthetic restore investor contact'
from bito_portal_private.contact_access_events where relation_id='00000000-0000-4000-8000-000000000010' and contact_id=current_setting('bito.fresh_lifecycle_contact')::uuid;
set local role portal_ci_fresh_mandate_ingress;
do $review$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; obj uuid:='00000000-0000-4000-8000-000000000013'; existing_obj uuid:='00000000-0000-4000-8000-000000000012'; result jsonb; cmd jsonb; m uuid;
begin
 if bito_portal_private.exclusive_mandate_status(obj)->>'status' is distinct from 'ontbreekt' then raise exception 'Received signature became reviewed authority';end if;
 cmd:=jsonb_build_object('actie','beoordelen','objectId',obj,'inviteId',current_setting('bito.fresh_invite_id'),'hash',current_setting('bito.fresh_invite_hash'),'bevoegdheidGecontroleerd',false);
 begin
  perform bito_portal_private.runtime_mandate_invites(actor,cmd,null);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'written_mandate_required' then raise;end if;end;
 result:=bito_portal_private.runtime_mandate_invites(actor,jsonb_set(cmd,'{bevoegdheidGecontroleerd}','true'),null);
 m:=(result->'uitnodigingen'->0->>'mandaatId')::uuid;
 result:=bito_portal_private.exclusive_mandate_status(obj);
 if m is null or result->>'status' is distinct from 'akkoord' or result->>'dagen' is distinct from '45' or result->>'nawerkingMaanden' is distinct from '12' or result->>'start' is not null or result->>'einde' is not null then raise exception 'Reviewed mandate duration or timing failed';end if;
 perform set_config('bito.fresh_preparation_mandate',m::text,true);
end $review$;
reset role;
-- Simulate elapsed time only after the actual release timing tests.
update bito_portal_private.exclusive_mandates set first_release_at=now()-interval '40 days',ends_at=now()+interval '5 days' where id=(select mandate_id from bito_portal_private.exclusive_release_pins where publication_id=current_setting('bito.fresh_test_publication')::uuid and revision=6);
select set_config('bito.fresh_renewal_mandate',(select mandate_id::text from bito_portal_private.exclusive_release_pins where publication_id=current_setting('bito.fresh_test_publication')::uuid and revision=6),true);
set local role portal_ci_fresh_mandate_task_ingress;
do $sweep$
declare result jsonb;
begin
 result:=bito_portal_private.sweep_mandate_renewal_tasks(null,100);
 if result->>'status' is distinct from 'ok' or (result->>'errors')::int<>0 then raise exception 'Mandate task sweep failed: %',result;end if;
 perform bito_portal_private.sweep_mandate_renewal_tasks(null,100);
 if has_table_privilege(current_user,'public.taken','SELECT') or has_function_privilege(current_user,'bito_portal_private.sync_mandate_renewal_task(uuid)','EXECUTE') then raise exception 'Mandate task ingress bypass';end if;
end $sweep$;
reset role;
do $task_audit$
begin
 if (select count(*) from public.taken where source_kind='connect_mandaat' and source_id=current_setting('bito.fresh_preparation_mandate')::uuid and source_slot='mandaat_voorbereiding' and status='open')<>1 or (select count(*) from public.taken where source_kind='connect_mandaat' and source_id=current_setting('bito.fresh_renewal_mandate')::uuid and source_slot='mandaat_verlenging' and status='open')<>1 then raise exception 'Mandate task missing or duplicated';end if;
end $task_audit$;
set local role portal_ci_fresh_mandate_ingress;
do $renewal$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; obj uuid:='00000000-0000-4000-8000-000000000013'; existing_obj uuid:='00000000-0000-4000-8000-000000000012'; contact uuid:=current_setting('bito.fresh_lifecycle_contact')::uuid; m uuid:=current_setting('bito.fresh_preparation_mandate')::uuid; predecessor uuid:=current_setting('bito.fresh_renewal_mandate')::uuid; result jsonb; replay jsonb;
begin
 result:=bito_portal_private.prepare_mandate_renewal(actor,existing_obj,predecessor,contact,45);
 replay:=bito_portal_private.prepare_mandate_renewal(actor,existing_obj,predecessor,contact,45);
 if result->>'status' is distinct from 'voorbereid' or result->>'id' is null or result->>'id' is distinct from replay->>'id' or result->'voorwaarden'->>'startwijze' is distinct from 'aansluitend' then raise exception 'Renewal proposal replay failed';end if;
 begin
  perform bito_portal_private.prepare_mandate_renewal(actor,existing_obj,predecessor,contact,60);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'active_renewal_proposal_exists' then raise;end if;end;
 perform bito_portal_private.runtime_mandate_command(actor,obj,jsonb_build_object('actie','mandaat_opzeggen','objectId',obj,'expectedMandate',m,'reden','Synthetic withdrawal'));
 if bito_portal_private.exclusive_mandate_status(obj)->>'status' is distinct from 'opgezegd' then raise exception 'Mandate withdrawal failed';end if;
 m:=(bito_portal_private.exclusive_mandate_status(existing_obj)->>'id')::uuid;
 perform bito_portal_private.runtime_mandate_command(actor,existing_obj,jsonb_build_object('actie','mandaat_opzeggen','objectId',existing_obj,'expectedMandate',m,'reden','Synthetic active withdrawal'));
end $renewal$;
reset role;
set local role portal_ci_fresh_mandate_task_ingress;
select bito_portal_private.sweep_mandate_renewal_tasks(null,100);
reset role;
do $audit$
begin
 if exists(select 1 from public.taken where source_kind='connect_mandaat' and source_id in(current_setting('bito.fresh_preparation_mandate')::uuid,current_setting('bito.fresh_renewal_mandate')::uuid) and status in('open','in_uitvoering','wacht_op_reactie')) then raise exception 'Revocation retained mandate tasks';end if;
 if (select count(*) from bito_portal_private.mandate_renewal_proposals where predecessor_id=current_setting('bito.fresh_renewal_mandate')::uuid)<>1 then raise exception 'Renewal created duplicate proposal';end if;
 if not exists(select 1 from bito_portal_private.publications where object_id='00000000-0000-4000-8000-000000000012' and status='gepauzeerd') or bito_portal_private.exclusive_release_active(current_setting('bito.fresh_test_publication')::uuid,6) then raise exception 'Revocation retained live offer';end if;
 if has_any_column_privilege('portal_ci_fresh_seller_executor','bito_portal_private.exclusive_mandates','INSERT') or has_any_column_privilege('portal_ci_fresh_mandate_executor','bito_portal_private.terms_evidence','INSERT') or has_function_privilege('portal_ci_fresh_ingress','bito_portal_private.runtime_mandate_invites(uuid,jsonb,text)','EXECUTE') then raise exception 'Mandate separation failed';end if;
end $audit$;
-- Two separate objects prove a contract start never fabricates a publication.
insert into public.objecten(id,label,status,verkoper_relatie_id) values
 ('00000000-0000-4000-8000-000000000015','Synthetic agreement start','beschikbaar','00000000-0000-4000-8000-000000000010'),
 ('00000000-0000-4000-8000-000000000016','Synthetic fixed start','beschikbaar','00000000-0000-4000-8000-000000000010');
set local role portal_ci_fresh_mandate_ingress;
do $timing$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; obj uuid; mode text; day date; result jsonb; cmd jsonb;
begin
 for mode,obj in select * from (values('akkoord','00000000-0000-4000-8000-000000000015'::uuid),('handmatig','00000000-0000-4000-8000-000000000016'::uuid)) t(mode,obj) loop
  day:=case when mode='handmatig' then (now() at time zone 'Europe/Amsterdam')::date+1 else null end;
  cmd:=jsonb_build_object('actie','mandaat_registreren','objectId',obj,'expectedMandate',null,'partijId','00000000-0000-4000-8000-000000000010','vorm','publicatie','dagen',45,'nawerkingMaanden',12,'akkoordOp',to_char((now()-interval '2 hours') at time zone 'Europe/Amsterdam','YYYY-MM-DD"T"HH24:MI'),'uiterlijkPubliceren',null,'tekst','Synthetic timing agreement','uitzonderingen','','bewijs','Synthetic written evidence','kanaal','email','niveau','besloten','locatie','regio','media',jsonb_build_object('fotos',false,'documenten',false),'gecontroleerd',true,'startwijze',mode,'startdatum',day);
  if mode='handmatig' then
   begin
    perform bito_portal_private.runtime_mandate_command(actor,obj,jsonb_set(cmd,'{startdatum}',to_jsonb(day-2)));
    raise exception 'unexpected_success';
   exception when raise_exception then if sqlerrm<>'start_before_agreement' then raise;end if;end;
  end if;
  perform bito_portal_private.runtime_mandate_command(actor,obj,cmd);
  result:=bito_portal_private.exclusive_mandate_status(obj);
  if result->>'startwijze' is distinct from mode or result->>'start' is null or result->>'einde' is null or result->>'status' is distinct from (case when mode='handmatig' then 'akkoord' else 'actief' end) then raise exception 'Explicit start failed';end if;
 end loop;
end $timing$;
reset role;
do $timing_audit$
begin
 if exists(select 1 from bito_portal_private.exclusive_mandates where object_id in('00000000-0000-4000-8000-000000000015','00000000-0000-4000-8000-000000000016') and first_release_at is not null) then raise exception 'Contract start fabricated publication';end if;
 if bito_portal_private.current_publication_permission('00000000-0000-4000-8000-000000000015') is null or bito_portal_private.current_publication_permission('00000000-0000-4000-8000-000000000016') is not null then raise exception 'Future start release gate failed';end if;
end $timing_audit$;
select 'PASS: fresh seller invitation, received versus reviewed authority, 45-day mandate and revocation pause' as result;
-- A separate digital agreement uses the exact accepted timestamp, not review time.
insert into public.objecten(id,label,status,verkoper_relatie_id) values('00000000-0000-4000-8000-000000000017','Synthetic digital timing','beschikbaar','00000000-0000-4000-8000-000000000010');
set local role portal_ci_fresh_mandate_ingress;
do $timed_invite$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; obj uuid:='00000000-0000-4000-8000-000000000017'; result jsonb;
begin
 result:=bito_portal_private.runtime_mandate_invites(actor,jsonb_build_object('actie','uitnodigen','objectId',obj,'partijId','00000000-0000-4000-8000-000000000010','contactId',current_setting('bito.fresh_lifecycle_contact'),'expectedMandate',null,'gecontroleerd',true,'voorwaarden',jsonb_build_object('object','Synthetic timed invite','vorm','publicatie','dagen',45,'nawerkingMaanden',12,'uiterlijkPubliceren',null,'tekst','Synthetic timing authority','uitzonderingen','','niveau','besloten','locatie','regio','media',jsonb_build_object('fotos',false,'documenten',false),'startwijze','akkoord','startdatum',null)),repeat('d',64));
 perform set_config('bito.fresh_timed_invite',result->'uitnodigingen'->0->>'id',true);
end $timed_invite$;
reset role;
set local role portal_ci_fresh_seller_ingress;
do $timed_seller$
declare result jsonb; hash text;
begin
 result:=bito_portal_private.runtime_seller_mandate_link(repeat('d',64),'{"actie":"lezen"}');
 if result->'voorwaarden'->>'startwijze' is distinct from 'akkoord' then raise exception 'Signed timing absent';end if;
 hash:=result->>'hash';
 perform bito_portal_private.runtime_seller_mandate_link(repeat('d',64),jsonb_build_object('actie','bevestigen','naam','Synthetic seller','bevoegd',true,'akkoord',true,'hash',hash));
 perform set_config('bito.fresh_timed_hash',hash,true);
end $timed_seller$;
reset role;
set local role portal_ci_fresh_mandate_ingress;
do $timed_review$
begin
 perform bito_portal_private.runtime_mandate_invites('00000000-0000-4000-8000-000000000001',jsonb_build_object('actie','beoordelen','objectId','00000000-0000-4000-8000-000000000017','inviteId',current_setting('bito.fresh_timed_invite'),'hash',current_setting('bito.fresh_timed_hash'),'bevoegdheidGecontroleerd',true),null);
end $timed_review$;
reset role;
do $digital_timing$
begin
 if not exists(select 1 from bito_portal_private.mandate_invites i join bito_portal_private.exclusive_mandates m on m.id=i.mandate_id where i.id=current_setting('bito.fresh_timed_invite')::uuid and m.start_mode='akkoord' and m.contract_start_at=i.accepted_at and m.agreed_at=i.accepted_at and m.first_release_at is null) then raise exception 'Digital agreement timing changed';end if;
end $digital_timing$;
select 'PASS: fresh explicit agreement/fixed start and future publication gate, exact digital timing' as result;


-- Explicit renewal review, no early activation, and a separately seeded matured
-- proposal. now() is fixed for this entire rollback rehearsal; the second
-- fixture represents a prior proposal already past its agreed start.
set local role portal_ci_fresh_mandate_ingress;
do $prepare_review$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; obj uuid:='00000000-0000-4000-8000-000000000015'; predecessor uuid; proposal uuid; w jsonb;
begin
 predecessor:=(bito_portal_private.exclusive_mandate_status(obj)->>'id')::uuid;
 proposal:=bito_portal_private.runtime_mandate_renewal(actor,obj,jsonb_build_object('actie','mandaat_verlenging_voorbereiden','objectId',obj,'expectedMandate',predecessor,'contactId',current_setting('bito.fresh_lifecycle_contact'),'dagen',45,'startdatum',null));
 w:=bito_portal_private.runtime_mandate_renewal_list(actor,obj);
 if w->'voorstellen'->0->>'id' is distinct from proposal::text or w->'voorstellen'->0->>'status' is distinct from 'voorbereid' then raise exception 'Renewal workspace missing';end if;
 perform set_config('bito.fresh_review_proposal',proposal::text,true);
 perform set_config('bito.fresh_review_hash',w->'voorstellen'->0->>'hash',true);
end $prepare_review$;
reset role;
-- Backdate only synthetic proposal creation, not the signed content.
update bito_portal_private.mandate_renewal_proposals set created_at=now()-interval '2 minutes' where id=current_setting('bito.fresh_review_proposal')::uuid;
set local role portal_ci_fresh_mandate_ingress;
do $review_early$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; obj uuid:='00000000-0000-4000-8000-000000000015'; proposal uuid:=current_setting('bito.fresh_review_proposal')::uuid; h text:=current_setting('bito.fresh_review_hash'); cmd jsonb; before_state jsonb;
begin
 before_state:=bito_portal_private.exclusive_mandate_status(obj);
 cmd:=jsonb_build_object('actie','mandaat_verlenging_beoordelen','objectId',obj,'proposalId',proposal,'hash',h,'akkoordOp',to_char((now()-interval '1 minute') at time zone 'Europe/Amsterdam','YYYY-MM-DD"T"HH24:MI:SS'),'bewijs','Synthetic received written renewal','kanaal','email','gecontroleerd',true);
 begin
  perform bito_portal_private.runtime_mandate_renewal(actor,obj,jsonb_set(cmd,'{hash}',to_jsonb(repeat('0',64))));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'renewal_proof_conflict' then raise;end if;end;
 if bito_portal_private.runtime_mandate_renewal(actor,obj,cmd) is distinct from proposal or bito_portal_private.runtime_mandate_renewal(actor,obj,cmd) is distinct from proposal then raise exception 'Renewal review replay';end if;
 if bito_portal_private.runtime_mandate_renewal_list(actor,obj)->'voorstellen'->0->>'status' is distinct from 'gecontroleerd' or bito_portal_private.exclusive_mandate_status(obj) is distinct from before_state then raise exception 'Review altered existing mandate';end if;
 begin
  perform bito_portal_private.runtime_mandate_renewal(actor,obj,jsonb_build_object('actie','mandaat_verlenging_activeren','objectId',obj,'proposalId',proposal,'hash',h,'bevestigd',true));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'renewal_not_active' then raise;end if;end;
end $review_early$;
reset role;
-- Historical fixture with a valid written proposal, predecessor expired yesterday.
-- Use a separate object so neither the reviewed snapshot nor history above is rewritten.
update bito_portal_private.exclusive_mandates set agreed_at=now()-interval '46 days',contract_start_at=now()-interval '46 days',ends_at=now()-interval '1 day' where object_id='00000000-0000-4000-8000-000000000017' and revoked_at is null;
insert into bito_portal_private.mandate_renewal_proposals(predecessor_id,object_id,party_id,contact_id,recipient_email,snapshot,snapshot_hash,starts_at,ends_at,expires_at,created_by,created_at)
select m.id,m.object_id,m.party_id,c.id,lower(trim(c.email)),v.snapshot,encode(sha256(convert_to(v.snapshot::text,'UTF8')),'hex'),m.ends_at,m.ends_at+interval '45 days',m.ends_at,m.registered_by,now()-interval '3 days'
from bito_portal_private.exclusive_mandates m join bito_portal_private.seller_permissions sp on sp.id=m.permission_id join public.relatie_contactpersonen c on c.id=current_setting('bito.fresh_lifecycle_contact')::uuid
cross join lateral (select jsonb_build_object('type','verlenging','partij','Synthetic','contact','Synthetic','huidigMandaat',m.id,'huidigEinde',m.ends_at,'startwijze','aansluitend','start',m.ends_at,'einde',m.ends_at+interval '45 days','dagen',45,'vorm',m.scope,'nawerkingMaanden',m.tail_months,'tekst',m.terms,'uitzonderingen',m.exceptions,'niveau',sp.audience,'locatie',sp.location_scope,'media',jsonb_build_object('fotos',sp.allow_images,'documenten',sp.allow_documents)) snapshot) v
where m.object_id='00000000-0000-4000-8000-000000000017' and m.revoked_at is null;
set local role portal_ci_fresh_mandate_ingress;
do $activate_reviewed$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; obj uuid:='00000000-0000-4000-8000-000000000017'; p jsonb; cmd jsonb; result uuid; old uuid;
begin
 p:=bito_portal_private.runtime_mandate_renewal_list(actor,obj)->'voorstellen'->0;
 old:=(p->>'predecessorId')::uuid;
 cmd:=jsonb_build_object('actie','mandaat_verlenging_activeren','objectId',obj,'proposalId',p->>'id','hash',p->>'hash','bevestigd',true);
 begin
  perform bito_portal_private.runtime_mandate_renewal(actor,obj,cmd);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'written_mandate_required' then raise;end if;end;
 perform bito_portal_private.runtime_mandate_renewal(actor,obj,jsonb_build_object('actie','mandaat_verlenging_beoordelen','objectId',obj,'proposalId',p->>'id','hash',p->>'hash','akkoordOp',to_char((now()-interval '2 days') at time zone 'Europe/Amsterdam','YYYY-MM-DD"T"HH24:MI:SS'),'bewijs','Synthetic historical written renewal','kanaal','email','gecontroleerd',true));
 result:=bito_portal_private.runtime_mandate_renewal(actor,obj,cmd);
 if result is null or result=old then raise exception 'Renewal successor absent';end if;
 if bito_portal_private.runtime_mandate_renewal(actor,obj,cmd) is distinct from result then raise exception 'Renewal activation replay failed';end if;
 if bito_portal_private.exclusive_mandate_status(obj)->>'id' is distinct from result::text then raise exception 'Current mandate ordering failed';end if;
 perform set_config('bito.fresh_activated_mandate',result::text,true);
end $activate_reviewed$;
reset role;
do $renewal_audit$
begin
 if not exists(select 1 from bito_portal_private.mandate_renewal_proposals p join bito_portal_private.exclusive_mandates m on m.id=p.activated_mandate_id join bito_portal_private.exclusive_mandates prev on prev.id=p.predecessor_id where m.id=current_setting('bito.fresh_activated_mandate')::uuid and m.contract_start_at=p.starts_at and m.ends_at=p.ends_at and m.first_release_at is null and prev.ends_at=p.starts_at and prev.revoked_at is not null and p.reviewed_at is not null and p.evidence_ref='Synthetic historical written renewal') then raise exception 'Renewal history or period changed';end if;
 if has_function_privilege('portal_ci_fresh_seller_ingress','bito_portal_private.runtime_mandate_renewal(uuid,uuid,jsonb)','EXECUTE') then raise exception 'Seller can activate renewal';end if;
end $renewal_audit$;
select 'PASS: fresh written renewal review, early activation denial, distinct successor and preserved history' as result;
