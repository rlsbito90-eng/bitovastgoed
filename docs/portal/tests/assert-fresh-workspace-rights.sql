-- Disposable workspace rehearsal, after mandate and media roles exist.
grant select(id,bedrijfsnaam) on public.relaties to portal_ci_fresh_publication_executor;
grant select(id,relatie_id,email) on public.relatie_contactpersonen to portal_ci_fresh_publication_executor;
grant select(id,identity_issuer,identity_subject,status,relatie_id,contactpersoon_id) on bito_portal_private.accounts to portal_ci_fresh_publication_executor;
create policy fresh_workspace_accounts on bito_portal_private.accounts for select to portal_ci_fresh_publication_executor using(true);
create policy fresh_workspace_contacts on public.relatie_contactpersonen for select to portal_ci_fresh_publication_executor using(true);
grant update(voorwaarden) on bito_portal_private.publication_drafts to portal_ci_fresh_publication_executor;
grant execute on function bito_portal_private.valid_agreement_draft(jsonb),bito_portal_private.crm_media_selection_allowed(uuid,text,uuid,text),bito_portal_private.runtime_v1_live_access(text,text,text),bito_portal_private.runtime_mandate_command(uuid,uuid,jsonb),bito_portal_private.exclusive_mandate_status(uuid),bito_portal_private.exclusive_mandate_parties(uuid),bito_portal_private.runtime_mandate_renewal(uuid,uuid,jsonb),bito_portal_private.runtime_mandate_renewal_list(uuid,uuid) to portal_ci_fresh_publication_executor;
grant create on schema bito_portal_private to portal_ci_fresh_publication_executor;
alter function bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb) owner to portal_ci_fresh_publication_executor;
alter function bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb) security definer;
revoke create on schema bito_portal_private from portal_ci_fresh_publication_executor;
grant execute on function bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb) to portal_ci_fresh_internal_ingress;
insert into public.objecten(id,label,status) values('00000000-0000-4000-8000-000000000014','Synthetic workspace draft','beschikbaar');
set local role portal_ci_fresh_internal_ingress;
do $workspace$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; outsider uuid:='00000000-0000-4000-8000-000000000003'; obj uuid:='00000000-0000-4000-8000-000000000014'; prior_obj uuid:='00000000-0000-4000-8000-000000000013'; p uuid; w jsonb; cmd jsonb;
begin
 w:=bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('actie','lezen','objectId',obj));
 if w->'concept' is distinct from 'null'::jsonb or w->'mandaat'->>'status' is distinct from 'ontbreekt' then raise exception 'Blank workspace mismatch';end if;
 w:=bito_portal_private.runtime_internal_publication(actor,prior_obj,jsonb_build_object('actie','lezen','objectId',prior_obj));
 if w->'concept'->>'revision' is distinct from '6' or w->'mandaat'->>'status' is distinct from 'opgezegd' or jsonb_array_length(w->'mediaSelectie')<>1 then raise exception 'Existing workspace mismatch';end if;
 cmd:=jsonb_build_object('actie','aanmaken_standaard','objectId',obj,'inhoud',jsonb_build_object('titel','Synthetic workspace','regio','Synthetic','vastgoedtype','wonen','samenvatting','Synthetic'),'kenmerken',jsonb_build_object('rendementsbasisBevestigd',false));
 begin
  perform bito_portal_private.runtime_internal_publication(actor,obj,cmd||jsonb_build_object('mediaVoorselectie','[{"bron":"foto","bronId":"00000000-0000-4000-8000-000000000099","type":"foto","titel":"Other object","hoofdfoto":true}]'::jsonb));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'media_source_denied' then raise;end if;end;
 w:=bito_portal_private.runtime_internal_publication(actor,obj,cmd);
 p:=(w->'concept'->>'id')::uuid;
 if p is null or w->'concept'->>'revision' is distinct from '2' or w->'concept'->>'status' is distinct from 'concept' or w->'kenmerken'->>'rendementsbasisBevestigd' is distinct from 'false' then raise exception 'Standard workspace failed';end if;
 cmd:=jsonb_build_object('actie','opslaan_geheel','objectId',obj,'id',p,'expectedRevision',2,'wijzigingen',jsonb_build_object('niveau','besloten','inhoud',jsonb_build_object('titel','Synthetic edited workspace','regio','Synthetic','vastgoedtype','wonen','samenvatting','Synthetic'),'teaser',null,'relatieMachtigingen','[]'::jsonb,'accountMachtigingen','[]'::jsonb),'kenmerken',jsonb_build_object('rendementsbasisBevestigd',false));
 w:=bito_portal_private.runtime_internal_publication(actor,obj,cmd);
 if w->'concept'->>'revision' is distinct from '4' or w->'concept'->'inhoud'->>'titel' is distinct from 'Synthetic edited workspace' then raise exception 'Combined workspace save failed';end if;
 begin
  perform bito_portal_private.runtime_internal_publication(actor,obj,cmd);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'publication_revision_conflict' then raise;end if;end;
 begin
  perform bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('actie','publiceren','objectId',obj,'id',p,'expectedRevision',4));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'reviewed_config_required' then raise;end if;end;
 begin
  perform bito_portal_private.runtime_internal_publication(outsider,obj,jsonb_build_object('actie','lezen','objectId',obj));
  raise exception 'unexpected_success';
 exception when insufficient_privilege then if sqlerrm<>'internal_actor_required' then raise;end if;end;
 begin
  perform bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('actie','toestemming_koppelen','objectId',obj,'id',p,'expectedRevision',4));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'current_seller_consent_required' then raise;end if;end;
 if has_table_privilege(current_user,'bito_portal_private.publications','SELECT') or has_function_privilege(current_user,'bito_portal_private.runtime_v1_live_access(text,text,text)','EXECUTE') then raise exception 'Workspace ingress bypass';end if;
end $workspace$;
reset role;
do $workspace_audit$
begin
 if not exists(select 1 from bito_portal_private.publications where object_id='00000000-0000-4000-8000-000000000014' and revision=4 and status='concept' and released_revision is null) or has_function_privilege('portal_ci_fresh_ingress','bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb)','EXECUTE') then raise exception 'Workspace boundary failed';end if;
end $workspace_audit$;
select 'PASS: fresh internal workspace, standard draft, atomic save, object scope and release gate' as result;
