-- Review-only fresh seller mandate registration and digital acceptance. No real links, email dispatch or operational grants.
create function bito_portal_private.register_seller_permission(
 p_actor uuid,p_object uuid,p_previous uuid,p_party uuid,p_channel text,p_evidence text,p_confirmed timestamptz,p_audience text,p_location text,p_images boolean,p_documents boolean,p_expires timestamptz,p_authority_reviewed boolean)
returns uuid language plpgsql set search_path='' as $$
declare previous uuid; result uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_authority_reviewed is distinct from true or p_confirmed is null or p_confirmed>now() or (p_expires is not null and p_expires<=now()) or p_evidence is null or length(trim(p_evidence)) not between 1 and 500 then raise exception 'evidence_required';end if;
 if not bito_portal_private.crm_object_available(p_object) then raise exception 'object_not_available';end if;
 if not exists(select 1 from public.objecten o join public.relaties r on r.id=p_party and r.soft_deleted_at is null where o.id=p_object and p_party in(o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)) then raise exception 'party_not_available';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_object::text,739127));
 select id into previous from bito_portal_private.seller_permissions where object_id=p_object and revoked_at is null;
 if previous is distinct from p_previous then raise exception 'consent_revision_conflict';end if;
 if previous is not null then
  update bito_portal_private.seller_permissions set revoked_at=now(),revoked_by=p_actor,revoke_reason='Vervangen door nieuwe registratie' where id=previous;
 end if;
 insert into bito_portal_private.seller_permissions(object_id,party_id,channel,evidence_ref,confirmed_at,registered_by,audience,location_scope,allow_images,allow_documents,expires_at)
 values(p_object,p_party,p_channel,trim(p_evidence),p_confirmed,p_actor,p_audience,p_location,p_images,p_documents,p_expires) returning id into result;
 return result;
end $$;

create function bito_portal_private.revoke_seller_permission(p_actor uuid,p_object uuid,p_expected uuid,p_reason text)
returns boolean language plpgsql set search_path='' as $$
declare n integer;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_reason is null or length(trim(p_reason)) not between 1 and 500 then raise exception 'reason_required';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_object::text,739127));
 update bito_portal_private.seller_permissions set revoked_at=now(),revoked_by=p_actor,revoke_reason=trim(p_reason) where id=p_expected and object_id=p_object and revoked_at is null;
 get diagnostics n=row_count;if n<>1 then raise exception 'consent_revision_conflict';end if;return true;
end $$;

create function bito_portal_private.register_exclusive_mandate(p_actor uuid,p_object uuid,p_expected uuid,p_permission uuid,p_scope text,p_days integer,p_tail integer,p_agreed timestamptz,p_publish_by timestamptz,p_terms text,p_exceptions text,p_evidence text,p_verified boolean,p_start_mode text default 'publicatie',p_start_date date default null)
returns uuid language plpgsql set search_path='' as $$
declare p bito_portal_private.publications%rowtype; m bito_portal_private.exclusive_mandates%rowtype; s bito_portal_private.seller_permissions%rowtype; result uuid; period jsonb;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_verified is distinct from true or p_agreed is null or p_agreed>now() or (p_publish_by is not null and (not isfinite(p_publish_by) or p_publish_by<=now() or p_publish_by<=p_agreed or p_publish_by>p_agreed+interval '90 days')) or p_terms is null or length(trim(p_terms)) not between 1 and 12000 or p_evidence is null or length(trim(p_evidence)) not between 1 and 500 or p_exceptions is null or length(p_exceptions)>3000 then raise exception 'written_mandate_required';end if;
 period:=bito_portal_private.resolve_initial_mandate_period(p_start_mode,p_days,p_agreed,p_start_date,null);
 if (period->>'einde')::timestamptz<=now() or (p_publish_by is not null and p_publish_by<=(period->>'start')::timestamptz) then raise exception 'invalid_mandate_timing';end if;
 if not bito_portal_private.crm_object_available(p_object) then raise exception 'object_not_available';end if;
 -- Same lock order as release: publication row then object-level consent lock.
 select * into p from bito_portal_private.publications where object_id=p_object for update;
 perform pg_advisory_xact_lock(hashtextextended(p_object::text,739127));
 if p.status='gepubliceerd' then raise exception 'pause_before_new_mandate';end if;
 select * into m from bito_portal_private.exclusive_mandates where object_id=p_object and revoked_at is null;
 if m.id is distinct from p_expected then raise exception 'mandate_revision_conflict';end if;
 if m.id is not null then
  if (m.ends_at is null and (m.publish_by is null or m.publish_by>now())) or (m.ends_at>now() and (m.first_release_at is not null or m.publish_by is null or m.publish_by>now())) then raise exception 'active_mandate_exists';end if;
  update bito_portal_private.exclusive_mandates set revoked_at=now(),revoked_by=p_actor,revoke_reason='Verlopen mandaat vervangen door nieuw akkoord' where id=m.id;
 end if;
 select * into s from bito_portal_private.seller_permissions where id=p_permission and object_id=p_object and revoked_at is null and (expires_at is null or expires_at>now()) and channel in ('email','whatsapp','overeenkomst');
 if not found or not exists(select 1 from public.relaties where id=s.party_id and soft_deleted_at is null) or not exists(select 1 from public.objecten o where o.id=p_object and s.party_id in (o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)) then raise exception 'current_seller_consent_required';end if;
 insert into bito_portal_private.exclusive_mandates(object_id,permission_id,party_id,scope,duration_days,tail_months,agreed_at,publish_by,terms,terms_hash,exceptions,evidence_ref,registered_by,start_mode,contract_start_at,ends_at)
 values(p_object,p_permission,s.party_id,p_scope,p_days,p_tail,p_agreed,p_publish_by,p_terms,encode(sha256(convert_to(p_terms,'UTF8')),'hex'),p_exceptions,trim(p_evidence),p_actor,p_start_mode,(period->>'start')::timestamptz,(period->>'einde')::timestamptz) returning id into result;
 return result;
end $$;

create function bito_portal_private.exclusive_mandate_status(p_object uuid)
returns jsonb language sql stable set search_path='' as $$
 select coalesce((select jsonb_build_object('id',m.id,'status',case when m.revoked_at is not null then 'opgezegd' when (m.first_release_at is null and m.publish_by<=now()) or m.ends_at<=now() then 'verlopen' when s.revoked_at is not null or (s.expires_at is not null and s.expires_at<=now()) or r.soft_deleted_at is not null or not exists(select 1 from public.objecten o where o.id=m.object_id and m.party_id in(o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)) then 'toestemming_vervallen' when coalesce(m.contract_start_at,m.first_release_at) is null or coalesce(m.contract_start_at,m.first_release_at)>now() then 'akkoord' else 'actief' end,'vorm',m.scope,'dagen',m.duration_days,'nawerkingMaanden',m.tail_months,'partij',r.bedrijfsnaam,'akkoordOp',m.agreed_at,'uiterlijkPubliceren',m.publish_by,'start',coalesce(m.contract_start_at,m.first_release_at),'startwijze',m.start_mode,'einde',m.ends_at,'opgezegdOp',m.revoked_at,'reden',m.revoke_reason)
 from bito_portal_private.exclusive_mandates m join bito_portal_private.seller_permissions s on s.id=m.permission_id join public.relaties r on r.id=m.party_id where m.object_id=p_object order by m.registered_at desc,m.id desc limit 1),'{"status":"ontbreekt"}'::jsonb)
$$;

-- Narrow delegated pause: mandate executor cannot choose another publication action.
create function bito_portal_private.runtime_mandate_pause(p_actor uuid,p_id uuid,p_revision integer)
returns jsonb language sql volatile set search_path='' as $pause$
 select bito_portal_private.runtime_publication_command(p_actor,'pauzeren',p_id,null,p_revision)
$pause$;
revoke all on function bito_portal_private.runtime_mandate_pause(uuid,uuid,integer) from public,anon,authenticated,service_role;

create function bito_portal_private.revoke_exclusive_mandate(p_actor uuid,p_object uuid,p_expected uuid,p_reason text)
returns boolean language plpgsql set search_path='' as $$
declare p bito_portal_private.publications%rowtype; n integer;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_reason is null or length(trim(p_reason)) not between 1 and 500 then raise exception 'reason_required';end if;
 select * into p from bito_portal_private.publications where object_id=p_object for update;
 perform pg_advisory_xact_lock(hashtextextended(p_object::text,739127));
 update bito_portal_private.exclusive_mandates set revoked_at=now(),revoked_by=p_actor,revoke_reason=trim(p_reason) where id=p_expected and object_id=p_object and revoked_at is null;
 get diagnostics n=row_count;if n<>1 then raise exception 'mandate_revision_conflict';end if;
 if p.status='gepubliceerd' then perform bito_portal_private.runtime_mandate_pause(p_actor,p.id,p.revision);end if;
 return true;
end $$;

create function bito_portal_private.exclusive_mandate_parties(p_object uuid)
returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'label',coalesce(nullif(r.bedrijfsnaam,''),'Relatie')) order by r.bedrijfsnaam,r.id),'[]'::jsonb)
 from public.objecten o join public.relaties r on r.id in (o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id) and r.soft_deleted_at is null where o.id=p_object
$$;

create function bito_portal_private.runtime_mandate_command(p_actor uuid,p_object uuid,p_cmd jsonb)
returns uuid language plpgsql set search_path='' as $$
declare previous uuid; permission uuid; expected uuid; seller uuid; act text; agreed timestamptz; deadline timestamptz; p bito_portal_private.publications%rowtype; current_m bito_portal_private.exclusive_mandates%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>65536 or (p_cmd->>'objectId')::uuid is distinct from p_object then raise exception 'invalid_command';end if;
 act:=p_cmd->>'actie';expected:=(p_cmd->>'expectedMandate')::uuid;
 select * into p from bito_portal_private.publications where object_id=p_object for update;
 perform pg_advisory_xact_lock(hashtextextended(p_object::text,739127));
 select * into current_m from bito_portal_private.exclusive_mandates where object_id=p_object order by registered_at desc,id desc limit 1;
 if current_m.id is distinct from expected then raise exception 'mandate_revision_conflict';end if;
 if act='mandaat_opzeggen' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>4 or not(p_cmd ?& array['actie','objectId','expectedMandate','reden']) then raise exception 'invalid_command';end if;
  perform bito_portal_private.revoke_exclusive_mandate(p_actor,p_object,expected,p_cmd->>'reden');return expected;
 end if;
 if act is distinct from 'mandaat_registreren' or (select count(*) from jsonb_object_keys(p_cmd)) not in (17,19) or not(p_cmd ?& array['actie','objectId','expectedMandate','partijId','vorm','dagen','nawerkingMaanden','akkoordOp','uiterlijkPubliceren','tekst','uitzonderingen','bewijs','kanaal','niveau','locatie','media','gecontroleerd']) or ((select count(*) from jsonb_object_keys(p_cmd))=19 and not(p_cmd ?& array['startwijze','startdatum'])) then raise exception 'invalid_command';end if;
 if p_cmd->'gecontroleerd' is distinct from 'true'::jsonb or p.status='gepubliceerd' then raise exception 'written_mandate_required';end if;
 seller:=(p_cmd->>'partijId')::uuid;
 if not exists(select 1 from public.objecten o join public.relaties r on r.id=seller and r.soft_deleted_at is null where o.id=p_object and seller in (o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)) then raise exception 'party_not_available';end if;
 if current_m.id is not null and current_m.revoked_at is null and ((current_m.ends_at is null and (current_m.publish_by is null or current_m.publish_by>now())) or (current_m.ends_at>now() and (current_m.first_release_at is not null or current_m.publish_by is null or current_m.publish_by>now()))) then raise exception 'active_mandate_exists';end if;
 if p_cmd->>'kanaal' not in ('email','whatsapp','overeenkomst') or p_cmd->>'kanaal' is null or jsonb_typeof(p_cmd->'media') is distinct from 'object' then raise exception 'written_mandate_required';end if;
 if (select count(*) from jsonb_object_keys(p_cmd->'media'))<>2 or jsonb_typeof(p_cmd->'media'->'fotos') is distinct from 'boolean' or jsonb_typeof(p_cmd->'media'->'documenten') is distinct from 'boolean' then raise exception 'invalid_command';end if;
 if coalesce(p_cmd->>'akkoordOp','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2}[.][0-9]{6}Z)? (p_cmd->'uiterlijkPubliceren' is distinct from 'null'::jsonb and coalesce(p_cmd->>'uiterlijkPubliceren','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then raise exception 'invalid_command';end if;
 agreed:=case when right(p_cmd->>'akkoordOp',1)='Z' then (p_cmd->>'akkoordOp')::timestamptz else (p_cmd->>'akkoordOp')::timestamp at time zone 'Europe/Amsterdam' end;
 deadline:=(((p_cmd->>'uiterlijkPubliceren')::date+1)::timestamp) at time zone 'Europe/Amsterdam';
 select id into previous from bito_portal_private.seller_permissions where object_id=p_object and revoked_at is null;
 permission:=bito_portal_private.register_seller_permission(p_actor,p_object,previous,seller,p_cmd->>'kanaal',p_cmd->>'bewijs',agreed,p_cmd->>'niveau',p_cmd->>'locatie',(p_cmd->'media'->>'fotos')::boolean,(p_cmd->'media'->>'documenten')::boolean,null,true);
 return bito_portal_private.register_exclusive_mandate(p_actor,p_object,case when current_m.revoked_at is null then current_m.id else null end,permission,p_cmd->>'vorm',(p_cmd->>'dagen')::integer,(p_cmd->>'nawerkingMaanden')::integer,agreed,deadline,p_cmd->>'tekst',p_cmd->>'uitzonderingen',p_cmd->>'bewijs',true,case when p_cmd ? 'startwijze' then p_cmd->>'startwijze' else 'publicatie' end,(p_cmd->>'startdatum')::date);
end $;

-- Seller authority is distinct from an investor account block; require current CRM party/contact instead.
create function bito_portal_private.invite_contact_valid(o uuid,r uuid,c uuid,email_address text)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.objecten x join public.relaties y on y.id=r and y.soft_deleted_at is null join public.relatie_contactpersonen z on z.id=c and z.relatie_id=r and lower(trim(z.email))=email_address and nullif(trim(z.naam),'') is not null and nullif(trim(y.bedrijfsnaam),'') is not null where x.id=o and r in (x.eigenaar_relatie_id,x.verkoper_relatie_id,x.aanbieder_relatie_id)) and bito_portal_private.crm_object_available(o)
$$;

create function bito_portal_private.runtime_mandate_invites(p_actor uuid,p_cmd jsonb,p_hash text)
returns jsonb language plpgsql set search_path='' as $$
declare o uuid; r uuid;c uuid; expected uuid; act text; invite bito_portal_private.mandate_invites%rowtype; m bito_portal_private.exclusive_mandates%rowtype; p bito_portal_private.publications%rowtype; v jsonb; mail text; party_label text; contact_label text; expiry timestamptz; new_m uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>65536 then raise exception 'invalid_command';end if;
 o:=(p_cmd->>'objectId')::uuid;act:=p_cmd->>'actie';
 if o is null or not exists(select 1 from public.objecten where id=o) then raise exception 'object_scope_denied';end if;
 select * into p from bito_portal_private.publications where object_id=o for update;
 perform pg_advisory_xact_lock(hashtextextended(o::text,739127));
 if act='uitnodigen' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>7 or p_cmd->'gecontroleerd' is distinct from 'true'::jsonb or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p.status='gepubliceerd' then raise exception 'invalid_command';end if;
  r:=(p_cmd->>'partijId')::uuid;c:=(p_cmd->>'contactId')::uuid;expected:=(p_cmd->>'expectedMandate')::uuid;v:=p_cmd->'voorwaarden';
  select lower(trim(x.email)),coalesce(nullif(y.bedrijfsnaam,''),'Relatie'),coalesce(nullif(x.naam,''),'Contactpersoon') into mail,party_label,contact_label from public.relatie_contactpersonen x join public.relaties y on y.id=x.relatie_id where x.id=c and y.id=r;
  if mail is null or mail !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or not bito_portal_private.invite_contact_valid(o,r,c,mail) then raise exception 'party_not_available';end if;
  select * into m from bito_portal_private.exclusive_mandates where object_id=o order by registered_at desc,id desc limit 1;
  if m.id is distinct from expected then raise exception 'mandate_revision_conflict';end if;
  if m.id is not null and m.revoked_at is null and ((m.ends_at is null and (m.publish_by is null or m.publish_by>now())) or (m.ends_at>now() and (m.first_release_at is not null or m.publish_by is null or m.publish_by>now()))) then raise exception 'active_mandate_exists';end if;
  if exists(select 1 from bito_portal_private.mandate_invites i where i.object_id=o and i.revoked_at is null and i.mandate_id is null and (i.accepted_at is not null or i.expires_at>now())) then raise exception 'active_invite_exists';end if;
  if jsonb_typeof(v) is distinct from 'object' or (select count(*) from jsonb_object_keys(v)) not in (10,12) or not(v ?& array['object','vorm','dagen','nawerkingMaanden','uiterlijkPubliceren','tekst','uitzonderingen','niveau','locatie','media']) or ((select count(*) from jsonb_object_keys(v))=12 and not(v ?& array['startwijze','startdatum'])) or coalesce(length(trim(v->>'object')),0) not between 1 and 250 or coalesce(length(trim(v->>'tekst')),0) not between 1 and 12000 or coalesce(length(v->>'uitzonderingen'),3001)>3000 or coalesce(v->>'vorm','') not in ('publicatie','volledig') or coalesce(v->>'dagen','') not in ('14','30','45','60','90') or coalesce(v->>'nawerkingMaanden','') !~ '^([0-9]|1[012])$' or coalesce(v->>'niveau','') not in ('besloten','geselecteerd','vertrouwelijk') or coalesce(v->>'locatie','') not in ('verborgen','regio','plaats','adres') or jsonb_typeof(v->'media') is distinct from 'object' or jsonb_typeof(v->'media'->'fotos') is distinct from 'boolean' or jsonb_typeof(v->'media'->'documenten') is distinct from 'boolean' then raise exception 'invalid_command';end if;
  if (select count(*) from jsonb_object_keys(v->'media'))<>2 then raise exception 'invalid_command';end if;
  if v->'uiterlijkPubliceren' is distinct from 'null'::jsonb and coalesce(v->>'uiterlijkPubliceren','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'invalid_command';end if;
  if v ? 'startwijze' then
   if coalesce(v->>'startwijze','') not in ('publicatie','akkoord','handmatig') or ((v->>'startwijze'='handmatig') is distinct from (v->>'startdatum' is not null)) or (v->>'startdatum' is not null and (v->>'startdatum' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}
  if expiry<=now() or (v->>'uiterlijkPubliceren')::date>(now() at time zone 'Europe/Amsterdam')::date+89 then raise exception 'invalid_command';end if;
  v:=v||jsonb_build_object('partij',party_label,'contact',contact_label);
  insert into bito_portal_private.mandate_invites(object_id,party_id,contact_id,recipient_email,expected_mandate,token_hash,snapshot,terms_hash,created_by,expires_at)
  values(o,r,c,mail,expected,p_hash,v,encode(sha256(convert_to(v::text,'UTF8')),'hex'),p_actor,expiry);
 elsif act in ('intrekken','beoordelen') then
  select * into invite from bito_portal_private.mandate_invites where id=(p_cmd->>'inviteId')::uuid and object_id=o for update;
  if not found or invite.revoked_at is not null or invite.mandate_id is not null then raise exception 'object_scope_denied';end if;
  if act='intrekken' then
   if (select count(*) from jsonb_object_keys(p_cmd))<>3 then raise exception 'invalid_command';end if;
   update bito_portal_private.mandate_invites set revoked_at=now(),revoked_by=p_actor where id=invite.id;
  else
   if (select count(*) from jsonb_object_keys(p_cmd))<>5 or p_cmd->'bevoegdheidGecontroleerd' is distinct from 'true'::jsonb or invite.accepted_at is null or invite.terms_hash is distinct from p_cmd->>'hash' or not bito_portal_private.invite_contact_valid(o,invite.party_id,invite.contact_id,invite.recipient_email) then raise exception 'written_mandate_required';end if;
   v:=invite.snapshot;
   new_m:=bito_portal_private.runtime_mandate_command(p_actor,o,jsonb_build_object('actie','mandaat_registreren','objectId',o,'expectedMandate',invite.expected_mandate,'partijId',invite.party_id,'vorm',v->'vorm','dagen',v->'dagen','nawerkingMaanden',v->'nawerkingMaanden','akkoordOp',to_char(invite.accepted_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'uiterlijkPubliceren',v->'uiterlijkPubliceren','tekst',v->'tekst','uitzonderingen',v->'uitzonderingen','bewijs','Bito Connect digitaal akkoord '||invite.id::text,'kanaal','overeenkomst','niveau',v->'niveau','locatie',v->'locatie','media',v->'media','gecontroleerd',true)||case when v ? 'startwijze' then jsonb_build_object('startwijze',v->'startwijze','startdatum',v->'startdatum') else '{}'::jsonb end);
   update bito_portal_private.mandate_invites set mandate_id=new_m,reviewed_by=p_actor,reviewed_at=now() where id=invite.id;
  end if;
 elsif act is distinct from 'lezen' or (select count(*) from jsonb_object_keys(p_cmd))<>2 then raise exception 'invalid_command';end if;
 return jsonb_build_object('ok',true,'objectId',o,'contacten',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'partijId',x.relatie_id,'label',coalesce(nullif(x.naam,''),'Contactpersoon'),'email',lower(trim(x.email))) order by x.naam,x.id) from (select z.id,z.relatie_id,z.email,z.naam from public.relatie_contactpersonen z where z.email is not null and lower(trim(z.email)) ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' and bito_portal_private.invite_contact_valid(o,z.relatie_id,z.id,lower(trim(z.email))) order by z.naam,z.id limit 100) x),'[]'::jsonb),
 'uitnodigingen',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'status',case when i.mandate_id is not null then 'goedgekeurd' when i.revoked_at is not null then 'ingetrokken' when i.accepted_at is not null then 'ontvangen' when i.expires_at<=now() then 'verlopen' else 'open' end,'voorwaarden',i.snapshot,'hash',i.terms_hash,'geldigTot',i.expires_at,'naam',i.signer_name,'ontvangenOp',i.accepted_at,'mandaatId',i.mandate_id) order by i.created_at desc,i.id desc) from (select * from bito_portal_private.mandate_invites where object_id=o order by created_at desc,id desc limit 20) i),'[]'::jsonb));
end $$;

create function bito_portal_private.runtime_seller_mandate_link(p_hash text,p_cmd jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare i bito_portal_private.mandate_invites%rowtype; act text;
begin
 if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>4096 then raise exception 'link_not_available';end if;
 select * into i from bito_portal_private.mandate_invites where token_hash=p_hash for update;
 if not found or i.revoked_at is not null or i.expires_at<=now() or not bito_portal_private.invite_contact_valid(i.object_id,i.party_id,i.contact_id,i.recipient_email) then raise exception 'link_not_available';end if;
 act:=p_cmd->>'actie';
 if act='lezen' and (select count(*) from jsonb_object_keys(p_cmd))=1 then
  if i.accepted_at is not null then return jsonb_build_object('ok',true,'status','ontvangen','bewijs',i.id,'datum',i.accepted_at);end if;
  return jsonb_build_object('ok',true,'status','open','voorwaarden',i.snapshot,'hash',i.terms_hash,'geldigTot',i.expires_at);
 end if;
 if act is distinct from 'bevestigen' or (select count(*) from jsonb_object_keys(p_cmd))<>5 or p_cmd->'bevoegd' is distinct from 'true'::jsonb or p_cmd->'akkoord' is distinct from 'true'::jsonb or p_cmd->>'hash' is distinct from i.terms_hash or coalesce(length(trim(p_cmd->>'naam')),0) not between 2 and 160 then raise exception 'link_not_available';end if;
 if i.accepted_at is null then update bito_portal_private.mandate_invites set accepted_at=now(),signer_name=trim(p_cmd->>'naam') where id=i.id returning * into i;
 elsif i.signer_name is distinct from trim(p_cmd->>'naam') then raise exception 'link_not_available';end if;
 return jsonb_build_object('ok',true,'status','ontvangen','bewijs',i.id,'datum',i.accepted_at);
end $$;

create function bito_portal_private.resolve_initial_mandate_period(
 p_mode text,p_days integer,p_agreed timestamptz,p_fixed_date date default null,p_first_publication timestamptz default null
) returns jsonb language plpgsql stable set search_path='' as $$
declare start_at timestamptz; end_at timestamptz;
begin
 if p_mode is null or p_mode not in ('publicatie','akkoord','handmatig') or p_days is null or p_days not in (14,30,45,60,90) or p_agreed is null or not isfinite(p_agreed) then raise exception 'invalid_mandate_timing';end if;
 if (p_mode='handmatig') is distinct from (p_fixed_date is not null) then raise exception 'invalid_mandate_timing';end if;
 if p_fixed_date is not null and not isfinite(p_fixed_date) then raise exception 'invalid_mandate_timing';end if;
 if p_first_publication is not null and (not isfinite(p_first_publication) or p_first_publication<p_agreed) then raise exception 'invalid_publication_time';end if;
 start_at:=case p_mode when 'publicatie' then p_first_publication when 'akkoord' then p_agreed else p_fixed_date::timestamp at time zone 'Europe/Amsterdam' end;
 if start_at<p_agreed then raise exception 'start_before_agreement';end if;
 if start_at is not null then
  end_at:=((start_at at time zone 'Europe/Amsterdam')+make_interval(days=>p_days)) at time zone 'Europe/Amsterdam';
 end if;
 return jsonb_build_object('startwijze',p_mode,'start',start_at,'einde',end_at,'dagen',p_days);
end $$;

revoke all on function bito_portal_private.register_seller_permission(uuid,uuid,uuid,uuid,text,text,timestamptz,text,text,boolean,boolean,timestamptz,boolean),bito_portal_private.revoke_seller_permission(uuid,uuid,uuid,text),bito_portal_private.register_exclusive_mandate(uuid,uuid,uuid,uuid,text,integer,integer,timestamptz,timestamptz,text,text,text,boolean,text,date),bito_portal_private.exclusive_mandate_status(uuid),bito_portal_private.revoke_exclusive_mandate(uuid,uuid,uuid,text),bito_portal_private.exclusive_mandate_parties(uuid),bito_portal_private.runtime_mandate_command(uuid,uuid,jsonb),bito_portal_private.invite_contact_valid(uuid,uuid,uuid,text),bito_portal_private.runtime_mandate_invites(uuid,jsonb,text),bito_portal_private.runtime_seller_mandate_link(text,jsonb),bito_portal_private.resolve_initial_mandate_period(text,integer,timestamptz,date,timestamptz) from public,anon,authenticated,service_role;
 or (p_cmd->'uiterlijkPubliceren' is distinct from 'null'::jsonb and coalesce(p_cmd->>'uiterlijkPubliceren','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then raise exception 'invalid_command';end if;
 agreed:=(p_cmd->>'akkoordOp')::timestamp at time zone 'Europe/Amsterdam';
 deadline:=(((p_cmd->>'uiterlijkPubliceren')::date+1)::timestamp) at time zone 'Europe/Amsterdam';
 select id into previous from bito_portal_private.seller_permissions where object_id=p_object and revoked_at is null;
 permission:=bito_portal_private.register_seller_permission(p_actor,p_object,previous,seller,p_cmd->>'kanaal',p_cmd->>'bewijs',agreed,p_cmd->>'niveau',p_cmd->>'locatie',(p_cmd->'media'->>'fotos')::boolean,(p_cmd->'media'->>'documenten')::boolean,null,true);
 return bito_portal_private.register_exclusive_mandate(p_actor,p_object,case when current_m.revoked_at is null then current_m.id else null end,permission,p_cmd->>'vorm',(p_cmd->>'dagen')::integer,(p_cmd->>'nawerkingMaanden')::integer,agreed,deadline,p_cmd->>'tekst',p_cmd->>'uitzonderingen',p_cmd->>'bewijs',true,case when p_cmd ? 'startwijze' then p_cmd->>'startwijze' else 'publicatie' end,(p_cmd->>'startdatum')::date);
end $;

-- Seller authority is distinct from an investor account block; require current CRM party/contact instead.
create function bito_portal_private.invite_contact_valid(o uuid,r uuid,c uuid,email_address text)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.objecten x join public.relaties y on y.id=r and y.soft_deleted_at is null join public.relatie_contactpersonen z on z.id=c and z.relatie_id=r and lower(trim(z.email))=email_address and nullif(trim(z.naam),'') is not null and nullif(trim(y.bedrijfsnaam),'') is not null where x.id=o and r in (x.eigenaar_relatie_id,x.verkoper_relatie_id,x.aanbieder_relatie_id)) and bito_portal_private.crm_object_available(o)
$$;

create function bito_portal_private.runtime_mandate_invites(p_actor uuid,p_cmd jsonb,p_hash text)
returns jsonb language plpgsql set search_path='' as $$
declare o uuid; r uuid;c uuid; expected uuid; act text; invite bito_portal_private.mandate_invites%rowtype; m bito_portal_private.exclusive_mandates%rowtype; p bito_portal_private.publications%rowtype; v jsonb; mail text; party_label text; contact_label text; expiry timestamptz; new_m uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>65536 then raise exception 'invalid_command';end if;
 o:=(p_cmd->>'objectId')::uuid;act:=p_cmd->>'actie';
 if o is null or not exists(select 1 from public.objecten where id=o) then raise exception 'object_scope_denied';end if;
 select * into p from bito_portal_private.publications where object_id=o for update;
 perform pg_advisory_xact_lock(hashtextextended(o::text,739127));
 if act='uitnodigen' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>7 or p_cmd->'gecontroleerd' is distinct from 'true'::jsonb or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p.status='gepubliceerd' then raise exception 'invalid_command';end if;
  r:=(p_cmd->>'partijId')::uuid;c:=(p_cmd->>'contactId')::uuid;expected:=(p_cmd->>'expectedMandate')::uuid;v:=p_cmd->'voorwaarden';
  select lower(trim(x.email)),coalesce(nullif(y.bedrijfsnaam,''),'Relatie'),coalesce(nullif(x.naam,''),'Contactpersoon') into mail,party_label,contact_label from public.relatie_contactpersonen x join public.relaties y on y.id=x.relatie_id where x.id=c and y.id=r;
  if mail is null or mail !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or not bito_portal_private.invite_contact_valid(o,r,c,mail) then raise exception 'party_not_available';end if;
  select * into m from bito_portal_private.exclusive_mandates where object_id=o order by registered_at desc,id desc limit 1;
  if m.id is distinct from expected then raise exception 'mandate_revision_conflict';end if;
  if m.id is not null and m.revoked_at is null and ((m.ends_at is null and (m.publish_by is null or m.publish_by>now())) or (m.ends_at>now() and (m.first_release_at is not null or m.publish_by is null or m.publish_by>now()))) then raise exception 'active_mandate_exists';end if;
  if exists(select 1 from bito_portal_private.mandate_invites i where i.object_id=o and i.revoked_at is null and i.mandate_id is null and (i.accepted_at is not null or i.expires_at>now())) then raise exception 'active_invite_exists';end if;
  if jsonb_typeof(v) is distinct from 'object' or (select count(*) from jsonb_object_keys(v))<>10 or not(v ?& array['object','vorm','dagen','nawerkingMaanden','uiterlijkPubliceren','tekst','uitzonderingen','niveau','locatie','media']) or coalesce(length(trim(v->>'object')),0) not between 1 and 250 or coalesce(length(trim(v->>'tekst')),0) not between 1 and 12000 or coalesce(length(v->>'uitzonderingen'),3001)>3000 or coalesce(v->>'vorm','') not in ('publicatie','volledig') or coalesce(v->>'dagen','') not in ('14','30','45','60','90') or coalesce(v->>'nawerkingMaanden','') !~ '^([0-9]|1[012])$' or coalesce(v->>'niveau','') not in ('besloten','geselecteerd','vertrouwelijk') or coalesce(v->>'locatie','') not in ('verborgen','regio','plaats','adres') or jsonb_typeof(v->'media') is distinct from 'object' or jsonb_typeof(v->'media'->'fotos') is distinct from 'boolean' or jsonb_typeof(v->'media'->'documenten') is distinct from 'boolean' then raise exception 'invalid_command';end if;
  if (select count(*) from jsonb_object_keys(v->'media'))<>2 then raise exception 'invalid_command';end if;
  if v->'uiterlijkPubliceren' is distinct from 'null'::jsonb and coalesce(v->>'uiterlijkPubliceren','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'invalid_command';end if;
  expiry:=least(now()+interval '7 days',(((v->>'uiterlijkPubliceren')::date+1)::timestamp at time zone 'Europe/Amsterdam'));
  if expiry<=now() or (v->>'uiterlijkPubliceren')::date>(now() at time zone 'Europe/Amsterdam')::date+89 then raise exception 'invalid_command';end if;
  v:=v||jsonb_build_object('partij',party_label,'contact',contact_label);
  insert into bito_portal_private.mandate_invites(object_id,party_id,contact_id,recipient_email,expected_mandate,token_hash,snapshot,terms_hash,created_by,expires_at)
  values(o,r,c,mail,expected,p_hash,v,encode(sha256(convert_to(v::text,'UTF8')),'hex'),p_actor,expiry);
 elsif act in ('intrekken','beoordelen') then
  select * into invite from bito_portal_private.mandate_invites where id=(p_cmd->>'inviteId')::uuid and object_id=o for update;
  if not found or invite.revoked_at is not null or invite.mandate_id is not null then raise exception 'object_scope_denied';end if;
  if act='intrekken' then
   if (select count(*) from jsonb_object_keys(p_cmd))<>3 then raise exception 'invalid_command';end if;
   update bito_portal_private.mandate_invites set revoked_at=now(),revoked_by=p_actor where id=invite.id;
  else
   if (select count(*) from jsonb_object_keys(p_cmd))<>5 or p_cmd->'bevoegdheidGecontroleerd' is distinct from 'true'::jsonb or invite.accepted_at is null or invite.terms_hash is distinct from p_cmd->>'hash' or not bito_portal_private.invite_contact_valid(o,invite.party_id,invite.contact_id,invite.recipient_email) then raise exception 'written_mandate_required';end if;
   v:=invite.snapshot;
   new_m:=bito_portal_private.runtime_mandate_command(p_actor,o,jsonb_build_object('actie','mandaat_registreren','objectId',o,'expectedMandate',invite.expected_mandate,'partijId',invite.party_id,'vorm',v->'vorm','dagen',v->'dagen','nawerkingMaanden',v->'nawerkingMaanden','akkoordOp',to_char(invite.accepted_at at time zone 'Europe/Amsterdam','YYYY-MM-DD"T"HH24:MI'),'uiterlijkPubliceren',v->'uiterlijkPubliceren','tekst',v->'tekst','uitzonderingen',v->'uitzonderingen','bewijs','Bito Connect digitaal akkoord '||invite.id::text,'kanaal','overeenkomst','niveau',v->'niveau','locatie',v->'locatie','media',v->'media','gecontroleerd',true));
   update bito_portal_private.mandate_invites set mandate_id=new_m,reviewed_by=p_actor,reviewed_at=now() where id=invite.id;
  end if;
 elsif act is distinct from 'lezen' or (select count(*) from jsonb_object_keys(p_cmd))<>2 then raise exception 'invalid_command';end if;
 return jsonb_build_object('ok',true,'objectId',o,'contacten',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'partijId',x.relatie_id,'label',coalesce(nullif(x.naam,''),'Contactpersoon'),'email',lower(trim(x.email))) order by x.naam,x.id) from (select z.id,z.relatie_id,z.email,z.naam from public.relatie_contactpersonen z where z.email is not null and lower(trim(z.email)) ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' and bito_portal_private.invite_contact_valid(o,z.relatie_id,z.id,lower(trim(z.email))) order by z.naam,z.id limit 100) x),'[]'::jsonb),
 'uitnodigingen',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'status',case when i.mandate_id is not null then 'goedgekeurd' when i.revoked_at is not null then 'ingetrokken' when i.accepted_at is not null then 'ontvangen' when i.expires_at<=now() then 'verlopen' else 'open' end,'voorwaarden',i.snapshot,'hash',i.terms_hash,'geldigTot',i.expires_at,'naam',i.signer_name,'ontvangenOp',i.accepted_at,'mandaatId',i.mandate_id) order by i.created_at desc,i.id desc) from (select * from bito_portal_private.mandate_invites where object_id=o order by created_at desc,id desc limit 20) i),'[]'::jsonb));
end $$;

create function bito_portal_private.runtime_seller_mandate_link(p_hash text,p_cmd jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare i bito_portal_private.mandate_invites%rowtype; act text;
begin
 if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>4096 then raise exception 'link_not_available';end if;
 select * into i from bito_portal_private.mandate_invites where token_hash=p_hash for update;
 if not found or i.revoked_at is not null or i.expires_at<=now() or not bito_portal_private.invite_contact_valid(i.object_id,i.party_id,i.contact_id,i.recipient_email) then raise exception 'link_not_available';end if;
 act:=p_cmd->>'actie';
 if act='lezen' and (select count(*) from jsonb_object_keys(p_cmd))=1 then
  if i.accepted_at is not null then return jsonb_build_object('ok',true,'status','ontvangen','bewijs',i.id,'datum',i.accepted_at);end if;
  return jsonb_build_object('ok',true,'status','open','voorwaarden',i.snapshot,'hash',i.terms_hash,'geldigTot',i.expires_at);
 end if;
 if act is distinct from 'bevestigen' or (select count(*) from jsonb_object_keys(p_cmd))<>5 or p_cmd->'bevoegd' is distinct from 'true'::jsonb or p_cmd->'akkoord' is distinct from 'true'::jsonb or p_cmd->>'hash' is distinct from i.terms_hash or coalesce(length(trim(p_cmd->>'naam')),0) not between 2 and 160 then raise exception 'link_not_available';end if;
 if i.accepted_at is null then update bito_portal_private.mandate_invites set accepted_at=now(),signer_name=trim(p_cmd->>'naam') where id=i.id returning * into i;
 elsif i.signer_name is distinct from trim(p_cmd->>'naam') then raise exception 'link_not_available';end if;
 return jsonb_build_object('ok',true,'status','ontvangen','bewijs',i.id,'datum',i.accepted_at);
end $$;

create function bito_portal_private.resolve_initial_mandate_period(
 p_mode text,p_days integer,p_agreed timestamptz,p_fixed_date date default null,p_first_publication timestamptz default null
) returns jsonb language plpgsql stable set search_path='' as $$
declare start_at timestamptz; end_at timestamptz;
begin
 if p_mode is null or p_mode not in ('publicatie','akkoord','handmatig') or p_days is null or p_days not in (14,30,45,60,90) or p_agreed is null or not isfinite(p_agreed) then raise exception 'invalid_mandate_timing';end if;
 if (p_mode='handmatig') is distinct from (p_fixed_date is not null) then raise exception 'invalid_mandate_timing';end if;
 if p_fixed_date is not null and not isfinite(p_fixed_date) then raise exception 'invalid_mandate_timing';end if;
 if p_first_publication is not null and (not isfinite(p_first_publication) or p_first_publication<p_agreed) then raise exception 'invalid_publication_time';end if;
 start_at:=case p_mode when 'publicatie' then p_first_publication when 'akkoord' then p_agreed else p_fixed_date::timestamp at time zone 'Europe/Amsterdam' end;
 if start_at<p_agreed then raise exception 'start_before_agreement';end if;
 if start_at is not null then
  end_at:=((start_at at time zone 'Europe/Amsterdam')+make_interval(days=>p_days)) at time zone 'Europe/Amsterdam';
 end if;
 return jsonb_build_object('startwijze',p_mode,'start',start_at,'einde',end_at,'dagen',p_days);
end $$;

revoke all on function bito_portal_private.register_seller_permission(uuid,uuid,uuid,uuid,text,text,timestamptz,text,text,boolean,boolean,timestamptz,boolean),bito_portal_private.revoke_seller_permission(uuid,uuid,uuid,text),bito_portal_private.register_exclusive_mandate(uuid,uuid,uuid,uuid,text,integer,integer,timestamptz,timestamptz,text,text,text,boolean,text,date),bito_portal_private.exclusive_mandate_status(uuid),bito_portal_private.revoke_exclusive_mandate(uuid,uuid,uuid,text),bito_portal_private.exclusive_mandate_parties(uuid),bito_portal_private.runtime_mandate_command(uuid,uuid,jsonb),bito_portal_private.invite_contact_valid(uuid,uuid,uuid,text),bito_portal_private.runtime_mandate_invites(uuid,jsonb,text),bito_portal_private.runtime_seller_mandate_link(text,jsonb),bito_portal_private.resolve_initial_mandate_period(text,integer,timestamptz,date,timestamptz) from public,anon,authenticated,service_role;
 or (v->>'startdatum')::date<=(now() at time zone 'Europe/Amsterdam')::date or (v->>'startdatum')::date>(now() at time zone 'Europe/Amsterdam')::date+90)) then raise exception 'invalid_mandate_timing';end if;
   if v->>'startdatum' is not null and v->>'uiterlijkPubliceren' is not null and (v->>'startdatum')::date>(v->>'uiterlijkPubliceren')::date then raise exception 'invalid_mandate_timing';end if;
  end if;
  expiry:=least(now()+interval '7 days',(((v->>'uiterlijkPubliceren')::date+1)::timestamp at time zone 'Europe/Amsterdam'),((v->>'startdatum')::date::timestamp at time zone 'Europe/Amsterdam'));
  if expiry<=now() or (v->>'uiterlijkPubliceren')::date>(now() at time zone 'Europe/Amsterdam')::date+89 then raise exception 'invalid_command';end if;
  v:=v||jsonb_build_object('partij',party_label,'contact',contact_label);
  insert into bito_portal_private.mandate_invites(object_id,party_id,contact_id,recipient_email,expected_mandate,token_hash,snapshot,terms_hash,created_by,expires_at)
  values(o,r,c,mail,expected,p_hash,v,encode(sha256(convert_to(v::text,'UTF8')),'hex'),p_actor,expiry);
 elsif act in ('intrekken','beoordelen') then
  select * into invite from bito_portal_private.mandate_invites where id=(p_cmd->>'inviteId')::uuid and object_id=o for update;
  if not found or invite.revoked_at is not null or invite.mandate_id is not null then raise exception 'object_scope_denied';end if;
  if act='intrekken' then
   if (select count(*) from jsonb_object_keys(p_cmd))<>3 then raise exception 'invalid_command';end if;
   update bito_portal_private.mandate_invites set revoked_at=now(),revoked_by=p_actor where id=invite.id;
  else
   if (select count(*) from jsonb_object_keys(p_cmd))<>5 or p_cmd->'bevoegdheidGecontroleerd' is distinct from 'true'::jsonb or invite.accepted_at is null or invite.terms_hash is distinct from p_cmd->>'hash' or not bito_portal_private.invite_contact_valid(o,invite.party_id,invite.contact_id,invite.recipient_email) then raise exception 'written_mandate_required';end if;
   v:=invite.snapshot;
   new_m:=bito_portal_private.runtime_mandate_command(p_actor,o,jsonb_build_object('actie','mandaat_registreren','objectId',o,'expectedMandate',invite.expected_mandate,'partijId',invite.party_id,'vorm',v->'vorm','dagen',v->'dagen','nawerkingMaanden',v->'nawerkingMaanden','akkoordOp',to_char(invite.accepted_at at time zone 'Europe/Amsterdam','YYYY-MM-DD"T"HH24:MI'),'uiterlijkPubliceren',v->'uiterlijkPubliceren','tekst',v->'tekst','uitzonderingen',v->'uitzonderingen','bewijs','Bito Connect digitaal akkoord '||invite.id::text,'kanaal','overeenkomst','niveau',v->'niveau','locatie',v->'locatie','media',v->'media','gecontroleerd',true));
   update bito_portal_private.mandate_invites set mandate_id=new_m,reviewed_by=p_actor,reviewed_at=now() where id=invite.id;
  end if;
 elsif act is distinct from 'lezen' or (select count(*) from jsonb_object_keys(p_cmd))<>2 then raise exception 'invalid_command';end if;
 return jsonb_build_object('ok',true,'objectId',o,'contacten',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'partijId',x.relatie_id,'label',coalesce(nullif(x.naam,''),'Contactpersoon'),'email',lower(trim(x.email))) order by x.naam,x.id) from (select z.id,z.relatie_id,z.email,z.naam from public.relatie_contactpersonen z where z.email is not null and lower(trim(z.email)) ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' and bito_portal_private.invite_contact_valid(o,z.relatie_id,z.id,lower(trim(z.email))) order by z.naam,z.id limit 100) x),'[]'::jsonb),
 'uitnodigingen',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'status',case when i.mandate_id is not null then 'goedgekeurd' when i.revoked_at is not null then 'ingetrokken' when i.accepted_at is not null then 'ontvangen' when i.expires_at<=now() then 'verlopen' else 'open' end,'voorwaarden',i.snapshot,'hash',i.terms_hash,'geldigTot',i.expires_at,'naam',i.signer_name,'ontvangenOp',i.accepted_at,'mandaatId',i.mandate_id) order by i.created_at desc,i.id desc) from (select * from bito_portal_private.mandate_invites where object_id=o order by created_at desc,id desc limit 20) i),'[]'::jsonb));
end $$;

create function bito_portal_private.runtime_seller_mandate_link(p_hash text,p_cmd jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare i bito_portal_private.mandate_invites%rowtype; act text;
begin
 if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>4096 then raise exception 'link_not_available';end if;
 select * into i from bito_portal_private.mandate_invites where token_hash=p_hash for update;
 if not found or i.revoked_at is not null or i.expires_at<=now() or not bito_portal_private.invite_contact_valid(i.object_id,i.party_id,i.contact_id,i.recipient_email) then raise exception 'link_not_available';end if;
 act:=p_cmd->>'actie';
 if act='lezen' and (select count(*) from jsonb_object_keys(p_cmd))=1 then
  if i.accepted_at is not null then return jsonb_build_object('ok',true,'status','ontvangen','bewijs',i.id,'datum',i.accepted_at);end if;
  return jsonb_build_object('ok',true,'status','open','voorwaarden',i.snapshot,'hash',i.terms_hash,'geldigTot',i.expires_at);
 end if;
 if act is distinct from 'bevestigen' or (select count(*) from jsonb_object_keys(p_cmd))<>5 or p_cmd->'bevoegd' is distinct from 'true'::jsonb or p_cmd->'akkoord' is distinct from 'true'::jsonb or p_cmd->>'hash' is distinct from i.terms_hash or coalesce(length(trim(p_cmd->>'naam')),0) not between 2 and 160 then raise exception 'link_not_available';end if;
 if i.accepted_at is null then update bito_portal_private.mandate_invites set accepted_at=now(),signer_name=trim(p_cmd->>'naam') where id=i.id returning * into i;
 elsif i.signer_name is distinct from trim(p_cmd->>'naam') then raise exception 'link_not_available';end if;
 return jsonb_build_object('ok',true,'status','ontvangen','bewijs',i.id,'datum',i.accepted_at);
end $$;

create function bito_portal_private.resolve_initial_mandate_period(
 p_mode text,p_days integer,p_agreed timestamptz,p_fixed_date date default null,p_first_publication timestamptz default null
) returns jsonb language plpgsql stable set search_path='' as $$
declare start_at timestamptz; end_at timestamptz;
begin
 if p_mode is null or p_mode not in ('publicatie','akkoord','handmatig') or p_days is null or p_days not in (14,30,45,60,90) or p_agreed is null or not isfinite(p_agreed) then raise exception 'invalid_mandate_timing';end if;
 if (p_mode='handmatig') is distinct from (p_fixed_date is not null) then raise exception 'invalid_mandate_timing';end if;
 if p_fixed_date is not null and not isfinite(p_fixed_date) then raise exception 'invalid_mandate_timing';end if;
 if p_first_publication is not null and (not isfinite(p_first_publication) or p_first_publication<p_agreed) then raise exception 'invalid_publication_time';end if;
 start_at:=case p_mode when 'publicatie' then p_first_publication when 'akkoord' then p_agreed else p_fixed_date::timestamp at time zone 'Europe/Amsterdam' end;
 if start_at<p_agreed then raise exception 'start_before_agreement';end if;
 if start_at is not null then
  end_at:=((start_at at time zone 'Europe/Amsterdam')+make_interval(days=>p_days)) at time zone 'Europe/Amsterdam';
 end if;
 return jsonb_build_object('startwijze',p_mode,'start',start_at,'einde',end_at,'dagen',p_days);
end $$;

revoke all on function bito_portal_private.register_seller_permission(uuid,uuid,uuid,uuid,text,text,timestamptz,text,text,boolean,boolean,timestamptz,boolean),bito_portal_private.revoke_seller_permission(uuid,uuid,uuid,text),bito_portal_private.register_exclusive_mandate(uuid,uuid,uuid,uuid,text,integer,integer,timestamptz,timestamptz,text,text,text,boolean,text,date),bito_portal_private.exclusive_mandate_status(uuid),bito_portal_private.revoke_exclusive_mandate(uuid,uuid,uuid,text),bito_portal_private.exclusive_mandate_parties(uuid),bito_portal_private.runtime_mandate_command(uuid,uuid,jsonb),bito_portal_private.invite_contact_valid(uuid,uuid,uuid,text),bito_portal_private.runtime_mandate_invites(uuid,jsonb,text),bito_portal_private.runtime_seller_mandate_link(text,jsonb),bito_portal_private.resolve_initial_mandate_period(text,integer,timestamptz,date,timestamptz) from public,anon,authenticated,service_role;
 or (p_cmd->'uiterlijkPubliceren' is distinct from 'null'::jsonb and coalesce(p_cmd->>'uiterlijkPubliceren','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then raise exception 'invalid_command';end if;
 agreed:=(p_cmd->>'akkoordOp')::timestamp at time zone 'Europe/Amsterdam';
 deadline:=(((p_cmd->>'uiterlijkPubliceren')::date+1)::timestamp) at time zone 'Europe/Amsterdam';
 select id into previous from bito_portal_private.seller_permissions where object_id=p_object and revoked_at is null;
 permission:=bito_portal_private.register_seller_permission(p_actor,p_object,previous,seller,p_cmd->>'kanaal',p_cmd->>'bewijs',agreed,p_cmd->>'niveau',p_cmd->>'locatie',(p_cmd->'media'->>'fotos')::boolean,(p_cmd->'media'->>'documenten')::boolean,null,true);
 return bito_portal_private.register_exclusive_mandate(p_actor,p_object,case when current_m.revoked_at is null then current_m.id else null end,permission,p_cmd->>'vorm',(p_cmd->>'dagen')::integer,(p_cmd->>'nawerkingMaanden')::integer,agreed,deadline,p_cmd->>'tekst',p_cmd->>'uitzonderingen',p_cmd->>'bewijs',true,case when p_cmd ? 'startwijze' then p_cmd->>'startwijze' else 'publicatie' end,(p_cmd->>'startdatum')::date);
end $;

-- Seller authority is distinct from an investor account block; require current CRM party/contact instead.
create function bito_portal_private.invite_contact_valid(o uuid,r uuid,c uuid,email_address text)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.objecten x join public.relaties y on y.id=r and y.soft_deleted_at is null join public.relatie_contactpersonen z on z.id=c and z.relatie_id=r and lower(trim(z.email))=email_address and nullif(trim(z.naam),'') is not null and nullif(trim(y.bedrijfsnaam),'') is not null where x.id=o and r in (x.eigenaar_relatie_id,x.verkoper_relatie_id,x.aanbieder_relatie_id)) and bito_portal_private.crm_object_available(o)
$$;

create function bito_portal_private.runtime_mandate_invites(p_actor uuid,p_cmd jsonb,p_hash text)
returns jsonb language plpgsql set search_path='' as $$
declare o uuid; r uuid;c uuid; expected uuid; act text; invite bito_portal_private.mandate_invites%rowtype; m bito_portal_private.exclusive_mandates%rowtype; p bito_portal_private.publications%rowtype; v jsonb; mail text; party_label text; contact_label text; expiry timestamptz; new_m uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>65536 then raise exception 'invalid_command';end if;
 o:=(p_cmd->>'objectId')::uuid;act:=p_cmd->>'actie';
 if o is null or not exists(select 1 from public.objecten where id=o) then raise exception 'object_scope_denied';end if;
 select * into p from bito_portal_private.publications where object_id=o for update;
 perform pg_advisory_xact_lock(hashtextextended(o::text,739127));
 if act='uitnodigen' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>7 or p_cmd->'gecontroleerd' is distinct from 'true'::jsonb or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p.status='gepubliceerd' then raise exception 'invalid_command';end if;
  r:=(p_cmd->>'partijId')::uuid;c:=(p_cmd->>'contactId')::uuid;expected:=(p_cmd->>'expectedMandate')::uuid;v:=p_cmd->'voorwaarden';
  select lower(trim(x.email)),coalesce(nullif(y.bedrijfsnaam,''),'Relatie'),coalesce(nullif(x.naam,''),'Contactpersoon') into mail,party_label,contact_label from public.relatie_contactpersonen x join public.relaties y on y.id=x.relatie_id where x.id=c and y.id=r;
  if mail is null or mail !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or not bito_portal_private.invite_contact_valid(o,r,c,mail) then raise exception 'party_not_available';end if;
  select * into m from bito_portal_private.exclusive_mandates where object_id=o order by registered_at desc,id desc limit 1;
  if m.id is distinct from expected then raise exception 'mandate_revision_conflict';end if;
  if m.id is not null and m.revoked_at is null and ((m.ends_at is null and (m.publish_by is null or m.publish_by>now())) or (m.ends_at>now() and (m.first_release_at is not null or m.publish_by is null or m.publish_by>now()))) then raise exception 'active_mandate_exists';end if;
  if exists(select 1 from bito_portal_private.mandate_invites i where i.object_id=o and i.revoked_at is null and i.mandate_id is null and (i.accepted_at is not null or i.expires_at>now())) then raise exception 'active_invite_exists';end if;
  if jsonb_typeof(v) is distinct from 'object' or (select count(*) from jsonb_object_keys(v))<>10 or not(v ?& array['object','vorm','dagen','nawerkingMaanden','uiterlijkPubliceren','tekst','uitzonderingen','niveau','locatie','media']) or coalesce(length(trim(v->>'object')),0) not between 1 and 250 or coalesce(length(trim(v->>'tekst')),0) not between 1 and 12000 or coalesce(length(v->>'uitzonderingen'),3001)>3000 or coalesce(v->>'vorm','') not in ('publicatie','volledig') or coalesce(v->>'dagen','') not in ('14','30','45','60','90') or coalesce(v->>'nawerkingMaanden','') !~ '^([0-9]|1[012])$' or coalesce(v->>'niveau','') not in ('besloten','geselecteerd','vertrouwelijk') or coalesce(v->>'locatie','') not in ('verborgen','regio','plaats','adres') or jsonb_typeof(v->'media') is distinct from 'object' or jsonb_typeof(v->'media'->'fotos') is distinct from 'boolean' or jsonb_typeof(v->'media'->'documenten') is distinct from 'boolean' then raise exception 'invalid_command';end if;
  if (select count(*) from jsonb_object_keys(v->'media'))<>2 then raise exception 'invalid_command';end if;
  if v->'uiterlijkPubliceren' is distinct from 'null'::jsonb and coalesce(v->>'uiterlijkPubliceren','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'invalid_command';end if;
  expiry:=least(now()+interval '7 days',(((v->>'uiterlijkPubliceren')::date+1)::timestamp at time zone 'Europe/Amsterdam'));
  if expiry<=now() or (v->>'uiterlijkPubliceren')::date>(now() at time zone 'Europe/Amsterdam')::date+89 then raise exception 'invalid_command';end if;
  v:=v||jsonb_build_object('partij',party_label,'contact',contact_label);
  insert into bito_portal_private.mandate_invites(object_id,party_id,contact_id,recipient_email,expected_mandate,token_hash,snapshot,terms_hash,created_by,expires_at)
  values(o,r,c,mail,expected,p_hash,v,encode(sha256(convert_to(v::text,'UTF8')),'hex'),p_actor,expiry);
 elsif act in ('intrekken','beoordelen') then
  select * into invite from bito_portal_private.mandate_invites where id=(p_cmd->>'inviteId')::uuid and object_id=o for update;
  if not found or invite.revoked_at is not null or invite.mandate_id is not null then raise exception 'object_scope_denied';end if;
  if act='intrekken' then
   if (select count(*) from jsonb_object_keys(p_cmd))<>3 then raise exception 'invalid_command';end if;
   update bito_portal_private.mandate_invites set revoked_at=now(),revoked_by=p_actor where id=invite.id;
  else
   if (select count(*) from jsonb_object_keys(p_cmd))<>5 or p_cmd->'bevoegdheidGecontroleerd' is distinct from 'true'::jsonb or invite.accepted_at is null or invite.terms_hash is distinct from p_cmd->>'hash' or not bito_portal_private.invite_contact_valid(o,invite.party_id,invite.contact_id,invite.recipient_email) then raise exception 'written_mandate_required';end if;
   v:=invite.snapshot;
   new_m:=bito_portal_private.runtime_mandate_command(p_actor,o,jsonb_build_object('actie','mandaat_registreren','objectId',o,'expectedMandate',invite.expected_mandate,'partijId',invite.party_id,'vorm',v->'vorm','dagen',v->'dagen','nawerkingMaanden',v->'nawerkingMaanden','akkoordOp',to_char(invite.accepted_at at time zone 'Europe/Amsterdam','YYYY-MM-DD"T"HH24:MI'),'uiterlijkPubliceren',v->'uiterlijkPubliceren','tekst',v->'tekst','uitzonderingen',v->'uitzonderingen','bewijs','Bito Connect digitaal akkoord '||invite.id::text,'kanaal','overeenkomst','niveau',v->'niveau','locatie',v->'locatie','media',v->'media','gecontroleerd',true));
   update bito_portal_private.mandate_invites set mandate_id=new_m,reviewed_by=p_actor,reviewed_at=now() where id=invite.id;
  end if;
 elsif act is distinct from 'lezen' or (select count(*) from jsonb_object_keys(p_cmd))<>2 then raise exception 'invalid_command';end if;
 return jsonb_build_object('ok',true,'objectId',o,'contacten',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'partijId',x.relatie_id,'label',coalesce(nullif(x.naam,''),'Contactpersoon'),'email',lower(trim(x.email))) order by x.naam,x.id) from (select z.id,z.relatie_id,z.email,z.naam from public.relatie_contactpersonen z where z.email is not null and lower(trim(z.email)) ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' and bito_portal_private.invite_contact_valid(o,z.relatie_id,z.id,lower(trim(z.email))) order by z.naam,z.id limit 100) x),'[]'::jsonb),
 'uitnodigingen',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'status',case when i.mandate_id is not null then 'goedgekeurd' when i.revoked_at is not null then 'ingetrokken' when i.accepted_at is not null then 'ontvangen' when i.expires_at<=now() then 'verlopen' else 'open' end,'voorwaarden',i.snapshot,'hash',i.terms_hash,'geldigTot',i.expires_at,'naam',i.signer_name,'ontvangenOp',i.accepted_at,'mandaatId',i.mandate_id) order by i.created_at desc,i.id desc) from (select * from bito_portal_private.mandate_invites where object_id=o order by created_at desc,id desc limit 20) i),'[]'::jsonb));
end $$;

create function bito_portal_private.runtime_seller_mandate_link(p_hash text,p_cmd jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare i bito_portal_private.mandate_invites%rowtype; act text;
begin
 if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>4096 then raise exception 'link_not_available';end if;
 select * into i from bito_portal_private.mandate_invites where token_hash=p_hash for update;
 if not found or i.revoked_at is not null or i.expires_at<=now() or not bito_portal_private.invite_contact_valid(i.object_id,i.party_id,i.contact_id,i.recipient_email) then raise exception 'link_not_available';end if;
 act:=p_cmd->>'actie';
 if act='lezen' and (select count(*) from jsonb_object_keys(p_cmd))=1 then
  if i.accepted_at is not null then return jsonb_build_object('ok',true,'status','ontvangen','bewijs',i.id,'datum',i.accepted_at);end if;
  return jsonb_build_object('ok',true,'status','open','voorwaarden',i.snapshot,'hash',i.terms_hash,'geldigTot',i.expires_at);
 end if;
 if act is distinct from 'bevestigen' or (select count(*) from jsonb_object_keys(p_cmd))<>5 or p_cmd->'bevoegd' is distinct from 'true'::jsonb or p_cmd->'akkoord' is distinct from 'true'::jsonb or p_cmd->>'hash' is distinct from i.terms_hash or coalesce(length(trim(p_cmd->>'naam')),0) not between 2 and 160 then raise exception 'link_not_available';end if;
 if i.accepted_at is null then update bito_portal_private.mandate_invites set accepted_at=now(),signer_name=trim(p_cmd->>'naam') where id=i.id returning * into i;
 elsif i.signer_name is distinct from trim(p_cmd->>'naam') then raise exception 'link_not_available';end if;
 return jsonb_build_object('ok',true,'status','ontvangen','bewijs',i.id,'datum',i.accepted_at);
end $$;

create function bito_portal_private.resolve_initial_mandate_period(
 p_mode text,p_days integer,p_agreed timestamptz,p_fixed_date date default null,p_first_publication timestamptz default null
) returns jsonb language plpgsql stable set search_path='' as $$
declare start_at timestamptz; end_at timestamptz;
begin
 if p_mode is null or p_mode not in ('publicatie','akkoord','handmatig') or p_days is null or p_days not in (14,30,45,60,90) or p_agreed is null or not isfinite(p_agreed) then raise exception 'invalid_mandate_timing';end if;
 if (p_mode='handmatig') is distinct from (p_fixed_date is not null) then raise exception 'invalid_mandate_timing';end if;
 if p_fixed_date is not null and not isfinite(p_fixed_date) then raise exception 'invalid_mandate_timing';end if;
 if p_first_publication is not null and (not isfinite(p_first_publication) or p_first_publication<p_agreed) then raise exception 'invalid_publication_time';end if;
 start_at:=case p_mode when 'publicatie' then p_first_publication when 'akkoord' then p_agreed else p_fixed_date::timestamp at time zone 'Europe/Amsterdam' end;
 if start_at<p_agreed then raise exception 'start_before_agreement';end if;
 if start_at is not null then
  end_at:=((start_at at time zone 'Europe/Amsterdam')+make_interval(days=>p_days)) at time zone 'Europe/Amsterdam';
 end if;
 return jsonb_build_object('startwijze',p_mode,'start',start_at,'einde',end_at,'dagen',p_days);
end $$;

revoke all on function bito_portal_private.register_seller_permission(uuid,uuid,uuid,uuid,text,text,timestamptz,text,text,boolean,boolean,timestamptz,boolean),bito_portal_private.revoke_seller_permission(uuid,uuid,uuid,text),bito_portal_private.register_exclusive_mandate(uuid,uuid,uuid,uuid,text,integer,integer,timestamptz,timestamptz,text,text,text,boolean,text,date),bito_portal_private.exclusive_mandate_status(uuid),bito_portal_private.revoke_exclusive_mandate(uuid,uuid,uuid,text),bito_portal_private.exclusive_mandate_parties(uuid),bito_portal_private.runtime_mandate_command(uuid,uuid,jsonb),bito_portal_private.invite_contact_valid(uuid,uuid,uuid,text),bito_portal_private.runtime_mandate_invites(uuid,jsonb,text),bito_portal_private.runtime_seller_mandate_link(text,jsonb),bito_portal_private.resolve_initial_mandate_period(text,integer,timestamptz,date,timestamptz) from public,anon,authenticated,service_role;
