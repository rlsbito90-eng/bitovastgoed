-- Review-only fresh mandate follow-up and media selection; no external dispatch or storage access.
create function bito_portal_private.prepare_mandate_renewal(p_actor uuid,p_object uuid,p_expected uuid,p_contact uuid,p_days integer,p_start_date date default null)
returns jsonb language plpgsql set search_path='' as $$
declare m bito_portal_private.exclusive_mandates%rowtype; s bito_portal_private.seller_permissions%rowtype; p bito_portal_private.mandate_renewal_proposals%rowtype; mail text; contact_label text; party_label text; new_start timestamptz; new_end timestamptz; expires timestamptz; v jsonb;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_days is null or p_days not in (14,30,45,60,90) then raise exception 'invalid_duration';end if;
 perform 1 from bito_portal_private.publications where object_id=p_object for update;
 perform pg_advisory_xact_lock(hashtextextended(p_object::text,739127));
 select * into m from bito_portal_private.exclusive_mandates where object_id=p_object and revoked_at is null;
 if not found or m.id is distinct from p_expected or coalesce(m.contract_start_at,m.first_release_at) is null or coalesce(m.contract_start_at,m.first_release_at)>now() or m.ends_at<=now() then raise exception 'active_mandate_required';end if;
 select * into s from bito_portal_private.seller_permissions where id=m.permission_id and object_id=m.object_id and party_id=m.party_id and revoked_at is null and (expires_at is null or expires_at>now());
 if not found then raise exception 'current_seller_consent_required';end if;
 select lower(trim(c.email)),coalesce(nullif(c.naam,''),'Contactpersoon'),coalesce(nullif(r.bedrijfsnaam,''),'Relatie') into mail,contact_label,party_label from public.relatie_contactpersonen c join public.relaties r on r.id=c.relatie_id where c.id=p_contact and r.id=m.party_id;
 if mail is null or not bito_portal_private.invite_contact_valid(p_object,m.party_id,p_contact,mail) then raise exception 'party_not_available';end if;
 new_start:=coalesce(p_start_date::timestamp at time zone 'Europe/Amsterdam',m.ends_at);
 if new_start<m.ends_at then raise exception 'renewal_start_overlaps';end if;
 if new_start>m.ends_at+interval '90 days' then raise exception 'renewal_start_too_far';end if;
 new_end:=((new_start at time zone 'Europe/Amsterdam')+make_interval(days=>p_days)) at time zone 'Europe/Amsterdam';
 expires:=least(now()+interval '7 days',m.ends_at);
 if s.expires_at is not null and s.expires_at<new_end then raise exception 'permission_duration_insufficient';end if;
 v:=jsonb_build_object('type','verlenging','partij',party_label,'contact',contact_label,'huidigMandaat',m.id,'huidigEinde',m.ends_at,'startwijze',case when p_start_date is null then 'aansluitend' else 'handmatig' end,'start',new_start,'einde',new_end,'dagen',p_days,'vorm',m.scope,'nawerkingMaanden',m.tail_months,'tekst',m.terms,'uitzonderingen',m.exceptions,'niveau',s.audience,'locatie',s.location_scope,'media',jsonb_build_object('fotos',s.allow_images,'documenten',s.allow_documents));
 -- One immutable pending offer per predecessor. No silent supersession.
 select * into p from bito_portal_private.mandate_renewal_proposals where predecessor_id=m.id and (expires_at>now() or reviewed_at is not null) and activated_at is null order by created_at desc,id desc limit 1;
 if found then
  if p.snapshot is distinct from v or p.contact_id is distinct from p_contact or p.recipient_email is distinct from mail then raise exception 'active_renewal_proposal_exists';end if;
 else
  insert into bito_portal_private.mandate_renewal_proposals(predecessor_id,object_id,party_id,contact_id,recipient_email,snapshot,snapshot_hash,starts_at,ends_at,expires_at,created_by)
  values(m.id,p_object,m.party_id,p_contact,mail,v,encode(sha256(convert_to(v::text,'UTF8')),'hex'),new_start,new_end,expires,p_actor) returning * into p;
 end if;
 return jsonb_build_object('id',p.id,'status',case when p.reviewed_at is not null then 'gecontroleerd' else 'voorbereid' end,'voorwaarden',p.snapshot,'hash',p.snapshot_hash,'geldigTot',p.expires_at,'aangemaaktOp',p.created_at);
end $$;

create function bito_portal_private.sync_mandate_renewal_task(p_mandate uuid)
returns text language plpgsql set search_path='' as $$
declare m bito_portal_private.exclusive_mandates%rowtype; obj uuid; remaining integer; due date; priority public.taken.prioriteit%type; t public.taken%rowtype; valid boolean;
begin
 select object_id into obj from bito_portal_private.exclusive_mandates where id=p_mandate;
 if not found then return 'missing';end if;
 perform pg_advisory_xact_lock(hashtextextended(obj::text,739127));
 select * into strict m from bito_portal_private.exclusive_mandates where id=p_mandate;
 select exists(select 1 from bito_portal_private.seller_permissions s join public.relaties r on r.id=s.party_id and r.soft_deleted_at is null join public.objecten o on o.id=m.object_id
 where s.id=m.permission_id and s.object_id=m.object_id and s.party_id=m.party_id and s.revoked_at is null and (s.expires_at is null or s.expires_at>now()) and s.party_id in (o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)) and bito_portal_private.crm_object_available(m.object_id) into valid;
 if m.revoked_at is not null or m.ends_at<=now() or not valid then
  update public.taken set status='geannuleerd' where source_kind='connect_mandaat' and source_id=m.id and source_slot='mandaat_verlenging' and soft_deleted_at is null and status in ('open','in_uitvoering','wacht_op_reactie');
  return 'closed';
 end if;
 if coalesce(m.contract_start_at,m.first_release_at) is null or coalesce(m.contract_start_at,m.first_release_at)>now() or m.ends_at is null then return 'not_started';end if;
 due:=(m.ends_at at time zone 'Europe/Amsterdam')::date-14;
 remaining:=(m.ends_at at time zone 'Europe/Amsterdam')::date-(now() at time zone 'Europe/Amsterdam')::date;
 if remaining>14 then return 'not_due';end if;
 priority:=case when remaining<=3 then 'urgent' when remaining<=7 then 'hoog' else 'normaal' end;
 select * into t from public.taken where source_kind='connect_mandaat' and source_id=m.id and source_slot='mandaat_verlenging' order by case when soft_deleted_at is null and status in ('open','in_uitvoering','wacht_op_reactie') then 0 else 1 end,created_at,id limit 1;
 if found then
  if t.soft_deleted_at is not null or t.status not in ('open','in_uitvoering','wacht_op_reactie') then return 'history';end if;
  if t.object_id is distinct from m.object_id or t.relatie_id is distinct from m.party_id then return 'scope_conflict';end if;
  if not exists(select 1 from public.user_roles where user_id=t.owner_user_id and role in ('admin','medewerker')) then return 'owner_required';end if;
  update public.taken set prioriteit=priority where id=t.id and soft_deleted_at is null and status in ('open','in_uitvoering','wacht_op_reactie') and (case prioriteit when 'urgent' then 3 when 'hoog' then 2 when 'normaal' then 1 else 0 end)<(case priority when 'urgent' then 3 when 'hoog' then 2 else 1 end);
  return 'existing';
 end if;
 -- Registration actor is the temporary owner until dossier ownership is defined.
 if not exists(select 1 from public.user_roles where user_id=m.registered_by and role in ('admin','medewerker')) then return 'owner_required';end if;
 insert into public.taken(owner_user_id,titel,type_taak,prioriteit,status,object_id,relatie_id,source_kind,source_id,source_slot,deadline)
 values(m.registered_by,'Bito Connect: mandaatverlenging opvolgen','Follow-up',priority,'open',m.object_id,m.party_id,'connect_mandaat',m.id,'mandaat_verlenging',due)
 on conflict do nothing;
 return 'created_or_existing';
end $$;

create function bito_portal_private.sync_mandate_preparation_task(p_mandate uuid)
returns text language plpgsql set search_path='' as $$
declare m bito_portal_private.exclusive_mandates%rowtype; obj uuid; t public.taken%rowtype; valid boolean; due date; today date; priority public.taken.prioriteit%type; active_count integer;
begin
 select object_id into obj from bito_portal_private.exclusive_mandates where id=p_mandate;
 if not found then return 'missing';end if;
 perform pg_advisory_xact_lock(hashtextextended(obj::text,739127));
 select * into strict m from bito_portal_private.exclusive_mandates where id=p_mandate;
 select exists(select 1 from bito_portal_private.seller_permissions s join public.relaties r on r.id=s.party_id and r.soft_deleted_at is null join public.objecten o on o.id=m.object_id
 where s.id=m.permission_id and s.object_id=m.object_id and s.party_id=m.party_id and s.revoked_at is null and (s.expires_at is null or s.expires_at>now()) and s.party_id in (o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)) and bito_portal_private.crm_object_available(m.object_id) into valid;
 -- Publication completes preparation. Cancellation or loss of authority
 -- instead cancels the task. Already closed/manual history stays unchanged.
 if m.revoked_at is not null or not valid or m.ends_at<=now() or (m.first_release_at is null and m.publish_by<=now()) then
  update public.taken set status='geannuleerd' where source_kind='connect_mandaat' and source_id=m.id and source_slot='mandaat_voorbereiding' and soft_deleted_at is null and status in ('open','in_uitvoering','wacht_op_reactie');
  return 'closed';
 end if;
 if m.first_release_at is not null then
  update public.taken set status='afgerond' where source_kind='connect_mandaat' and source_id=m.id and source_slot='mandaat_voorbereiding' and soft_deleted_at is null and status in ('open','in_uitvoering','wacht_op_reactie');
  return 'published';
 end if;
 today:=(now() at time zone 'Europe/Amsterdam')::date;
 select count(*) into active_count from public.taken where source_kind='connect_mandaat' and source_id=m.id and source_slot='mandaat_voorbereiding' and soft_deleted_at is null and status in ('open','in_uitvoering','wacht_op_reactie');
 if active_count>1 then return 'scope_conflict';end if;
 select * into t from public.taken where source_kind='connect_mandaat' and source_id=m.id and source_slot='mandaat_voorbereiding' order by case when soft_deleted_at is null and status in ('open','in_uitvoering','wacht_op_reactie') then 0 else 1 end,created_at,id limit 1;
 if found then
  if t.soft_deleted_at is not null or t.status not in ('open','in_uitvoering','wacht_op_reactie') then return 'history';end if;
  if t.object_id is distinct from m.object_id or t.relatie_id is distinct from m.party_id then return 'scope_conflict';end if;
  if not exists(select 1 from public.user_roles where user_id=t.owner_user_id and role in ('admin','medewerker')) then return 'owner_required';end if;
  -- Use the actual saved task date, not the original seven-day default.
  -- No escalation if the user explicitly removed the deadline.
  if t.deadline is not null and t.deadline<today then
   update public.taken set prioriteit='hoog' where id=t.id and deadline=t.deadline and prioriteit in ('laag','normaal') and soft_deleted_at is null and status in ('open','in_uitvoering','wacht_op_reactie');
  end if;
  return 'existing';
 end if;
 if not exists(select 1 from public.user_roles where user_id=m.registered_by and role in ('admin','medewerker')) then return 'owner_required';end if;
 due:=(m.agreed_at at time zone 'Europe/Amsterdam')::date+7;
 priority:=case when due<today then 'hoog' else 'normaal' end;
 insert into public.taken(owner_user_id,titel,type_taak,prioriteit,status,object_id,relatie_id,source_kind,source_id,source_slot,deadline)
 values(m.registered_by,'Bito Connect: publicatie voorbereiden','Follow-up',priority,'open',m.object_id,m.party_id,'connect_mandaat',m.id,'mandaat_voorbereiding',due)
 on conflict do nothing;
 return 'created_or_existing';
end $$;

create function bito_portal_private.sweep_mandate_renewal_tasks(p_after uuid default null,p_limit integer default 100)
returns jsonb language plpgsql set search_path='' as $$
declare rec record; n integer:=0; errors integer:=0; last_id uuid; next_id uuid; outcomes jsonb:='{}'::jsonb; outcome text; preparation text;
begin
 if p_limit is null or p_limit not between 1 and 100 then raise exception 'invalid_batch_size';end if;
 if not pg_try_advisory_xact_lock(739127,3901) then
  return jsonb_build_object('status','busy','processed',0,'errors',0,'nextCursor',p_after,'outcomes','{}'::jsonb);
 end if;
 for rec in
  select m.id from bito_portal_private.exclusive_mandates m
  where (p_after is null or m.id>p_after) and (
   (m.revoked_at is null and m.first_release_at is null and (m.publish_by is null or m.publish_by>now()) and not exists(select 1 from public.taken t where t.source_kind='connect_mandaat' and t.source_slot='mandaat_voorbereiding' and t.source_id=m.id))
   or exists(select 1 from public.taken t where t.source_kind='connect_mandaat' and t.source_slot='mandaat_voorbereiding' and t.source_id=m.id and t.soft_deleted_at is null and t.status in ('open','in_uitvoering','wacht_op_reactie'))
   or 
   (m.revoked_at is null and coalesce(m.contract_start_at,m.first_release_at)<=now() and m.ends_at>now()
    and (m.ends_at at time zone 'Europe/Amsterdam')::date<=(now() at time zone 'Europe/Amsterdam')::date+14
    and not exists(select 1 from public.taken t where t.source_kind='connect_mandaat' and t.source_slot='mandaat_verlenging' and t.source_id=m.id))
   or exists(select 1 from public.taken t where t.source_kind='connect_mandaat' and t.source_slot='mandaat_verlenging' and t.source_id=m.id and t.soft_deleted_at is null and t.status in ('open','in_uitvoering','wacht_op_reactie'))
  ) order by m.id limit p_limit+1
 loop
  if n=p_limit then next_id:=last_id;exit;end if;
  begin
   preparation:=bito_portal_private.sync_mandate_preparation_task(rec.id);
   outcome:=bito_portal_private.sync_mandate_renewal_task(rec.id);
   if preparation in ('scope_conflict','owner_required') or outcome in ('scope_conflict','owner_required') then errors:=errors+1;end if;
   outcomes:=jsonb_set(outcomes,array['voorbereiding_'||preparation],to_jsonb(coalesce((outcomes->>('voorbereiding_'||preparation))::integer,0)+1),true);
  exception when others then
   -- Isolate a failed dossier. Return only a count, never private exception data.
   outcome:='error';errors:=errors+1;
  end;
  outcomes:=jsonb_set(outcomes,array[outcome],to_jsonb(coalesce((outcomes->>outcome)::integer,0)+1),true);
  n:=n+1;last_id:=rec.id;
 end loop;
 return jsonb_build_object('status','ok','processed',n,'errors',errors,'nextCursor',next_id,'outcomes',outcomes);
end $$;

create function bito_portal_private.crm_media_selection_allowed(p_object uuid,p_source text,p_id uuid,p_kind text)
returns boolean language sql stable set search_path='' as $selection$
 select exists(select 1 from bito_portal_private.crm_media_source(p_object,p_source,p_id) s where s.kind=p_kind)
$selection$;

create function bito_portal_private.runtime_save_media(p_actor uuid,p_id uuid,p_revision integer,p_items jsonb,p_reviewed boolean)
returns integer language plpgsql set search_path='' as $$
declare p bito_portal_private.publications%rowtype; item jsonb; a bito_portal_private.prepared_media%rowtype; n integer:=0;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_reviewed is distinct from true or p_items is null or jsonb_typeof(p_items)<>'array' or octet_length(p_items::text)>24000 then raise exception 'invalid_media_selection';end if;
 if jsonb_array_length(p_items)>40 then raise exception 'invalid_media_selection';end if;
 select * into p from bito_portal_private.publications where id=p_id for update;
 if not found or p.revision is distinct from p_revision then raise exception 'publication_revision_conflict';end if;
 if p.status not in ('concept','gepauzeerd') then raise exception 'not_editable';end if;
 delete from bito_portal_private.media_drafts where publication_id=p.id;
 for item in select value from jsonb_array_elements(p_items) loop
  if jsonb_typeof(item)<>'object' or (select count(*) from jsonb_object_keys(item))<>5 or not (item ?& array['bron','bronId','type','titel','hoofdfoto'])
   or jsonb_typeof(item->'hoofdfoto')<>'boolean' or jsonb_typeof(item->'titel')<>'string' then raise exception 'invalid_media_item';end if;
  select * into a from bito_portal_private.prepared_media where object_id=p.object_id and active and bron=item->>'bron' and bron_id=(item->>'bronId')::uuid;
  if not found or a.media_type is distinct from item->>'type' or not bito_portal_private.prepared_media_source_current(a.id,a.object_id,a.digest) then raise exception 'media_source_denied';end if;
  n:=n+1;
  insert into bito_portal_private.media_drafts values(p.id,a.id,a.digest,n,item->>'type',trim(item->>'titel'),(item->>'hoofdfoto')::boolean);
 end loop;
 -- Only after every selected artifact passed current provenance/digest validation.
 update bito_portal_private.publication_drafts set media_voorselectie=null where publication_id=p.id;
 update bito_portal_private.publications set revision=p.revision+1 where id=p.id;
 insert into bito_portal_private.publication_events(publication_id,revision,actie,actor_id) values(p.id,p.revision+1,'opslaan_media',p_actor);
 return p.revision+1;
end $$;

create function bito_portal_private.runtime_save_publication_bundle(p_actor uuid,p_id uuid,p_revision integer,p_level text,p_content jsonb,p_facts jsonb,p_relations uuid[],p_accounts uuid[],p_media jsonb default null,p_reviewed boolean default false)
returns jsonb language plpgsql set search_path='' as $$
declare result jsonb; consent uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 -- Keep authoritative consent reference; never accept it from this request.
 select bito_portal_private.current_publication_permission(p.object_id) into consent from bito_portal_private.publication_drafts d join bito_portal_private.publications p on p.id=d.publication_id where p.id=p_id and p.revision=p_revision for update of p;
 if not found then raise exception 'publication_revision_conflict';end if;
 perform bito_portal_private.runtime_publication_command(p_actor,'opslaan',p_id,null,p_revision,p_level,p_content,consent,p_relations,p_accounts);
 result:=bito_portal_private.runtime_publication_command(p_actor,'opslaan_kenmerken',p_id,null,p_revision+1,null,p_facts);
 if p_media is not null then
  perform bito_portal_private.runtime_save_media(p_actor,p_id,p_revision+2,p_media,p_reviewed);
  result:=jsonb_set(result,'{revision}',to_jsonb(p_revision+3));
 end if;
 return result;
end $$;

revoke all on function bito_portal_private.prepare_mandate_renewal(uuid,uuid,uuid,uuid,integer,date),bito_portal_private.sync_mandate_renewal_task(uuid),bito_portal_private.sync_mandate_preparation_task(uuid),bito_portal_private.sweep_mandate_renewal_tasks(uuid,integer),bito_portal_private.crm_media_selection_allowed(uuid,text,uuid,text),bito_portal_private.runtime_save_media(uuid,uuid,integer,jsonb,boolean),bito_portal_private.runtime_save_publication_bundle(uuid,uuid,integer,text,jsonb,jsonb,uuid[],uuid[],jsonb,boolean) from public,anon,authenticated,service_role;


-- Review of a received written renewal is separate from activating a successor.
-- Nothing extends or republishes an object automatically.
create function bito_portal_private.runtime_mandate_renewal(p_actor uuid,p_object uuid,p_cmd jsonb)
returns uuid language plpgsql volatile set search_path='' as $renewal$
declare p bito_portal_private.mandate_renewal_proposals%rowtype; m bito_portal_private.exclusive_mandates%rowtype; s bito_portal_private.seller_permissions%rowtype; pub bito_portal_private.publications%rowtype; act text; result uuid; accepted timestamptz; proof text; channel text;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>8192 or (p_cmd->>'objectId')::uuid is distinct from p_object then raise exception 'invalid_command';end if;
 act:=p_cmd->>'actie';
 if act='mandaat_verlenging_voorbereiden' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>6 or not(p_cmd ?& array['actie','objectId','expectedMandate','contactId','dagen','startdatum']) then raise exception 'invalid_command';end if;
  return (bito_portal_private.prepare_mandate_renewal(p_actor,p_object,(p_cmd->>'expectedMandate')::uuid,(p_cmd->>'contactId')::uuid,(p_cmd->>'dagen')::integer,(p_cmd->>'startdatum')::date)->>'id')::uuid;
 end if;
 if act not in ('mandaat_verlenging_beoordelen','mandaat_verlenging_activeren') or act is null then raise exception 'invalid_command';end if;
 select * into pub from bito_portal_private.publications where object_id=p_object for update;
 perform pg_advisory_xact_lock(hashtextextended(p_object::text,739127));
 select * into p from bito_portal_private.mandate_renewal_proposals where id=(p_cmd->>'proposalId')::uuid and object_id=p_object for update;
 if not found or p.snapshot_hash is distinct from p_cmd->>'hash' or p.snapshot_hash is distinct from encode(sha256(convert_to(p.snapshot::text,'UTF8')),'hex') then raise exception 'renewal_proof_conflict';end if;
 if act='mandaat_verlenging_beoordelen' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>8 or not(p_cmd ?& array['actie','objectId','proposalId','hash','akkoordOp','bewijs','kanaal','gecontroleerd']) or p_cmd->'gecontroleerd' is distinct from 'true'::jsonb or coalesce(p_cmd->>'akkoordOp','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}$' then raise exception 'written_mandate_required';end if;
  accepted:=(p_cmd->>'akkoordOp')::timestamp at time zone 'Europe/Amsterdam';
  proof:=trim(p_cmd->>'bewijs');channel:=p_cmd->>'kanaal';
  if accepted>now() or accepted<p.created_at or accepted>p.expires_at or coalesce(length(proof),0) not between 1 and 500 or coalesce(channel,'') not in ('email','whatsapp','overeenkomst') then raise exception 'written_mandate_required';end if;
  if p.reviewed_at is not null then
   if p.accepted_at is distinct from accepted or p.evidence_ref is distinct from proof or p.evidence_channel is distinct from channel then raise exception 'renewal_proof_conflict';end if;
   return p.id;
  end if;
 else
  if (select count(*) from jsonb_object_keys(p_cmd))<>5 or not(p_cmd ?& array['actie','objectId','proposalId','hash','bevestigd']) or p_cmd->'bevestigd' is distinct from 'true'::jsonb then raise exception 'invalid_command';end if;
  if p.activated_mandate_id is not null then return p.activated_mandate_id;end if;
  if p.reviewed_at is null then raise exception 'written_mandate_required';end if;
  if now()<p.starts_at or now()>=p.ends_at then raise exception 'renewal_not_active';end if;
 end if;
 select * into m from bito_portal_private.exclusive_mandates where id=p.predecessor_id and object_id=p_object and revoked_at is null;
 if not found or m.party_id is distinct from p.party_id or m.ends_at is distinct from (p.snapshot->>'huidigEinde')::timestamptz or p.starts_at<m.ends_at or p.snapshot->>'tekst' is distinct from m.terms or p.snapshot->>'vorm' is distinct from m.scope or (p.snapshot->>'nawerkingMaanden')::integer is distinct from m.tail_months or p.snapshot->>'uitzonderingen' is distinct from m.exceptions then raise exception 'mandate_revision_conflict';end if;
 select * into s from bito_portal_private.seller_permissions where id=m.permission_id and object_id=p_object and party_id=p.party_id and revoked_at is null and (expires_at is null or expires_at>=p.ends_at);
 if not found or not bito_portal_private.invite_contact_valid(p_object,p.party_id,p.contact_id,p.recipient_email) or not bito_portal_private.crm_object_available(p_object) or s.audience is distinct from p.snapshot->>'niveau' or s.location_scope is distinct from p.snapshot->>'locatie' or s.allow_images is distinct from (p.snapshot->'media'->>'fotos')::boolean or s.allow_documents is distinct from (p.snapshot->'media'->>'documenten')::boolean then raise exception 'current_seller_consent_required';end if;
 if act='mandaat_verlenging_beoordelen' then
  update bito_portal_private.mandate_renewal_proposals set accepted_at=accepted,reviewed_at=now(),reviewed_by=p_actor,evidence_ref=proof,evidence_channel=channel where id=p.id;
  return p.id;
 end if;
 if m.ends_at>now() then raise exception 'renewal_not_active';end if;
 if pub.status='gepubliceerd' then perform bito_portal_private.runtime_mandate_pause(p_actor,pub.id,pub.revision);end if;
 update bito_portal_private.exclusive_mandates set revoked_at=now(),revoked_by=p_actor,revoke_reason='Verlopen mandaat opgevolgd door gecontroleerde verlenging' where id=m.id;
 insert into bito_portal_private.exclusive_mandates(object_id,permission_id,party_id,scope,duration_days,tail_months,agreed_at,terms,terms_hash,exceptions,evidence_ref,registered_by,start_mode,contract_start_at,ends_at)
 values(m.object_id,m.permission_id,m.party_id,m.scope,(p.snapshot->>'dagen')::integer,m.tail_months,p.accepted_at,m.terms,m.terms_hash,m.exceptions,p.evidence_ref,p_actor,'handmatig',p.starts_at,p.ends_at) returning id into result;
 update bito_portal_private.mandate_renewal_proposals set activated_at=now(),activated_mandate_id=result where id=p.id;
 return result;
end $renewal$;
create function bito_portal_private.runtime_mandate_renewal_list(p_actor uuid,p_object uuid)
returns jsonb language plpgsql stable set search_path='' as $renewals$
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if not exists(select 1 from public.objecten where id=p_object) then raise exception 'object_scope_denied';end if;
 return jsonb_build_object('contacten',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'label',c.naam) order by c.naam,c.id) from (select c.id,c.naam from public.relatie_contactpersonen c join bito_portal_private.exclusive_mandates m on m.party_id=c.relatie_id and m.object_id=p_object and m.revoked_at is null where bito_portal_private.invite_contact_valid(p_object,c.relatie_id,c.id,lower(trim(c.email))) order by c.naam,c.id limit 100) c),'[]'::jsonb),
 'voorstellen',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'contactId',p.contact_id,'predecessorId',p.predecessor_id,'status',case when p.activated_mandate_id is not null then 'geactiveerd' when p.ends_at<=now() then 'verlopen' when p.reviewed_at is not null then 'gecontroleerd' when p.expires_at<=now() then 'verlopen' else 'voorbereid' end,'voorwaarden',p.snapshot,'hash',p.snapshot_hash,'geldigTot',p.expires_at,'aangemaaktOp',p.created_at,'nieuwMandaatId',p.activated_mandate_id) order by p.created_at desc,p.id desc) from (select * from bito_portal_private.mandate_renewal_proposals where object_id=p_object order by created_at desc,id desc limit 20) p),'[]'::jsonb));
end $renewals$;
revoke all on function bito_portal_private.runtime_mandate_renewal(uuid,uuid,jsonb),bito_portal_private.runtime_mandate_renewal_list(uuid,uuid) from public,anon,authenticated,service_role;
