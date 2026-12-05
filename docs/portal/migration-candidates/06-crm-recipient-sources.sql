-- REVIEW CANDIDATE 06d — actual CRM recipient and seller-contact sources.
-- Separate seller authority from investor-account access: investor contact
-- blocks are not a seller mandate revocation. Seller authority still needs
-- current object party membership, valid CRM contact/email and manual review.
-- Recipient options use the same current legal-source/account gate as offer
-- access, with the CRM email only for internal eligibility (not provider proof).
-- Requires reviewed restricted owners and the grants rehearsed separately.
-- No data, roles, production grants or external actions.
create or replace function bito_portal_private.invite_contact_valid(o uuid,r uuid,c uuid,email_address text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.objecten x join public.relaties y on y.id=r and y.soft_deleted_at is null join public.relatie_contactpersonen z on z.id=c and z.relatie_id=r and lower(trim(z.email))=email_address and nullif(trim(z.naam),'') is not null and nullif(trim(y.bedrijfsnaam),'') is not null where x.id=o and r in (x.eigenaar_relatie_id,x.verkoper_relatie_id,x.aanbieder_relatie_id)) and bito_portal_private.crm_object_available(o)
$$;

create or replace function bito_portal_private.runtime_mandate_invites(p_actor uuid,p_cmd jsonb,p_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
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
  if m.id is not null and m.revoked_at is null and ((m.first_release_at is null and (m.publish_by is null or m.publish_by>now())) or m.ends_at>now()) then raise exception 'active_mandate_exists';end if;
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
  if act='intrekken' then update bito_portal_private.mandate_invites set revoked_at=now(),revoked_by=p_actor where id=invite.id;
  else
   if p_cmd->'bevoegdheidGecontroleerd' is distinct from 'true'::jsonb or invite.accepted_at is null or invite.terms_hash is distinct from p_cmd->>'hash' or not bito_portal_private.invite_contact_valid(o,invite.party_id,invite.contact_id,invite.recipient_email) then raise exception 'written_mandate_required';end if;
   v:=invite.snapshot;
   new_m:=bito_portal_private.runtime_mandate_command(p_actor,o,jsonb_build_object('actie','mandaat_registreren','objectId',o,'expectedMandate',invite.expected_mandate,'partijId',invite.party_id,'vorm',v->'vorm','dagen',v->'dagen','nawerkingMaanden',v->'nawerkingMaanden','akkoordOp',to_char(invite.accepted_at at time zone 'Europe/Amsterdam','YYYY-MM-DD"T"HH24:MI'),'uiterlijkPubliceren',v->'uiterlijkPubliceren','tekst',v->'tekst','uitzonderingen',v->'uitzonderingen','bewijs','Bito Connect digitaal akkoord '||invite.id::text,'kanaal','overeenkomst','niveau',v->'niveau','locatie',v->'locatie','media',v->'media','gecontroleerd',true));
   update bito_portal_private.mandate_invites set mandate_id=new_m,reviewed_by=p_actor,reviewed_at=now() where id=invite.id;
  end if;
 elsif act is distinct from 'lezen' then raise exception 'invalid_command';end if;
 return jsonb_build_object('ok',true,'objectId',o,'contacten',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'partijId',x.relatie_id,'label',coalesce(nullif(x.naam,''),'Contactpersoon'),'email',lower(trim(x.email))) order by x.naam,x.id) from (select z.id,z.relatie_id,z.naam,z.email from public.relatie_contactpersonen z where z.email is not null and lower(trim(z.email)) ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' and bito_portal_private.invite_contact_valid(o,z.relatie_id,z.id,lower(trim(z.email))) order by z.naam,z.id limit 100) x),'[]'::jsonb),
 'uitnodigingen',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'status',case when i.mandate_id is not null then 'goedgekeurd' when i.revoked_at is not null then 'ingetrokken' when i.accepted_at is not null then 'ontvangen' when i.expires_at<=now() then 'verlopen' else 'open' end,'voorwaarden',i.snapshot,'hash',i.terms_hash,'geldigTot',i.expires_at,'naam',i.signer_name,'ontvangenOp',i.accepted_at,'mandaatId',i.mandate_id) order by i.created_at desc,i.id desc) from (select * from bito_portal_private.mandate_invites where object_id=o order by created_at desc,id desc limit 20) i),'[]'::jsonb));
end $$;

create or replace function bito_portal_private.runtime_internal_publication(p_actor uuid,p_object uuid,p_command jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p bito_portal_private.publications%rowtype; d bito_portal_private.publication_drafts%rowtype;
 act text:=p_command->>'actie'; rev integer; changes jsonb; consent uuid; core jsonb; facts jsonb; media jsonb; c jsonb; rels uuid[]; accts uuid[]; pending jsonb; item jsonb; source_id uuid; source_type text;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>65536 or act is null or (p_command->>'objectId')::uuid is distinct from p_object then raise exception 'invalid_command';end if;
 if not exists(select 1 from public.objecten where id=p_object) then raise exception 'object_scope_denied';end if;
 select * into p from bito_portal_private.publications where object_id=p_object for update;
 if act in ('mandaat_registreren','mandaat_opzeggen') then
  perform bito_portal_private.runtime_mandate_command(p_actor,p_object,p_command);
 elsif act in ('aanmaken','aanmaken_standaard') then
  if p.id is not null then raise exception 'publication_revision_conflict';end if;
  if act='aanmaken' then perform bito_portal_private.runtime_publication_command(p_actor,'aanmaken',null,p_object,0);
  else
   perform bito_portal_private.runtime_create_standard(p_actor,p_object,p_command->'inhoud',p_command->'kenmerken');
   pending:=p_command->'mediaVoorselectie';
   if pending is not null then
    if jsonb_typeof(pending)<>'array' or octet_length(pending::text)>24000 then raise exception 'invalid_media_selection';end if;
    if jsonb_array_length(pending)>40 then raise exception 'invalid_media_selection';end if;
    for item in select value from jsonb_array_elements(pending) loop
     if jsonb_typeof(item)<>'object' or (select count(*) from jsonb_object_keys(item))<>5 or not(item ?& array['bron','bronId','type','titel','hoofdfoto']) or jsonb_typeof(item->'hoofdfoto')<>'boolean' or jsonb_typeof(item->'titel')<>'string' or length(trim(item->>'titel')) not between 1 and 160 then raise exception 'invalid_media_item';end if;
     source_id:=(item->>'bronId')::uuid;source_type:=item->>'type';
     if item->>'bron'='foto' then
      if not bito_portal_private.crm_media_selection_allowed(p_object,'foto',source_id,source_type) then raise exception 'media_source_denied';end if;
     elsif item->>'bron'='document' then
      if source_type is distinct from 'plattegrond' or not bito_portal_private.crm_media_selection_allowed(p_object,'document',source_id,source_type) then raise exception 'media_source_denied';end if;
     else raise exception 'invalid_media_item';end if;
     if (item->>'hoofdfoto')::boolean and source_type is distinct from 'foto' then raise exception 'invalid_media_item';end if;
    end loop;
    if (select count(*) from jsonb_array_elements(pending) x)<>(select count(distinct (x->>'bron',x->>'bronId')) from jsonb_array_elements(pending) x) or (select count(*) from jsonb_array_elements(pending) x where (x->>'hoofdfoto')::boolean)>1 then raise exception 'invalid_media_selection';end if;
    if jsonb_array_length(pending)>0 then
     update bito_portal_private.publication_drafts set media_voorselectie=pending where publication_id=(select id from bito_portal_private.publications where object_id=p_object);
    end if;
   end if;
  end if;
 elsif act<>'lezen' then
  if p.id is null or p.id is distinct from (p_command->>'id')::uuid then raise exception 'object_scope_denied';end if;
  rev:=(p_command->>'expectedRevision')::integer;
  if rev is distinct from p.revision then raise exception 'publication_revision_conflict';end if;
  select * into strict d from bito_portal_private.publication_drafts where publication_id=p.id;
  changes:=p_command->'wijzigingen';
  if act in ('opslaan','opslaan_geheel') then
   if changes->>'niveau'='openbaar' or changes->'teaser' is distinct from 'null'::jsonb then raise exception 'public_teaser_not_implemented';end if;
   rels:=array(select x::uuid from jsonb_array_elements_text(changes->'relatieMachtigingen') x);
   accts:=array(select x::uuid from jsonb_array_elements_text(changes->'accountMachtigingen') x);
   if act='opslaan_geheel' then
    perform bito_portal_private.runtime_save_publication_bundle(p_actor,p.id,rev,changes->>'niveau',changes->'inhoud',p_command->'kenmerken',rels,accts,p_command->'media'->'selectie',coalesce((p_command->'media'->>'beoordeeld')::boolean,false));
    if p_command ? 'voorwaarden' then
     if not bito_portal_private.valid_agreement_draft(p_command->'voorwaarden') then raise exception 'invalid_agreement_draft';end if;
     update bito_portal_private.publication_drafts set voorwaarden=p_command->'voorwaarden' where publication_id=p.id;
    end if;
   else perform bito_portal_private.runtime_publication_command(p_actor,'opslaan',p.id,null,rev,changes->>'niveau',changes->'inhoud',d.toestemming_versie,rels,accts);end if;
  elsif act='opslaan_kenmerken' then perform bito_portal_private.runtime_publication_command(p_actor,act,p.id,null,rev,null,p_command->'kenmerken');
  elsif act='opslaan_media' then perform bito_portal_private.runtime_save_media(p_actor,p.id,rev,p_command->'selectie',(p_command->>'beoordeeld')::boolean);
  elsif act='toestemming_koppelen' then
   if p.status not in ('concept','gepauzeerd') then raise exception 'not_editable';end if;
   perform pg_advisory_xact_lock(hashtextextended(p_object::text,739127));
   consent:=bito_portal_private.current_publication_permission(p_object);
   if consent is null then raise exception 'current_seller_consent_required';end if;
   update bito_portal_private.publication_drafts set toestemming_versie=consent where publication_id=p.id;
   update bito_portal_private.publications set revision=rev+1 where id=p.id;
   insert into bito_portal_private.publication_events(publication_id,revision,actie,actor_id) values(p.id,rev+1,act,p_actor);
  elsif act in ('publiceren','pauzeren','archiveren') then
   if act='publiceren' then perform bito_portal_private.assert_reviewed_config_revision(p.id,(p_command->>'expectedConfigRevision')::integer);end if;
   perform bito_portal_private.runtime_publication_command(p_actor,act,p.id,null,rev);
  else raise exception 'invalid_command';end if;
 end if;
 select * into p from bito_portal_private.publications where object_id=p_object;
 c:=null;facts:=null;media:=null;
 if p.id is not null then
  select * into strict d from bito_portal_private.publication_drafts where publication_id=p.id;
  core:='{"titel":"","regio":"","vastgoedtype":"","samenvatting":"","vraagprijs":null,"jaarhuur":null,"oppervlakte":null,"verhuursituatie":null,"strategie":null}'::jsonb||d.inhoud;
  facts:='{"oppervlakteType":null,"huurgrondslag":null,"prijsconditie":null,"peildatum":null,"adres":null,"bouwjaar":null,"energielabel":null,"aantalEenheden":null,"rendementsbasisBevestigd":false,"bestemming":null,"vergunningstatus":null,"transactievoorwaarden":null}'::jsonb||d.kenmerken;
  select coalesce(jsonb_agg(jsonb_build_object('bron',a.bron,'bronId',a.bron_id,'type',m.media_type,'titel',m.titel,'hoofdfoto',m.hoofdfoto) order by m.position),'[]'::jsonb) into media
   from bito_portal_private.media_drafts m join bito_portal_private.prepared_media a on a.id=m.asset_id where m.publication_id=p.id;
  c:=jsonb_build_object('id',p.id,'objectId',p.object_id,'revision',p.revision,'status',p.status,'niveau',d.niveau,'inhoud',core,'teaser',null,'relatieMachtigingen',d.relaties,'accountMachtigingen',d.accounts,'verkoperToestemmingVersie',d.toestemming_versie);
 end if;
 -- Only approved linked accounts are selectable. These labels remain internal.
 return jsonb_build_object('ok',true,'objectId',p_object,'concept',c,
  'mandaat',bito_portal_private.exclusive_mandate_status(p_object),
  'mandaatPartijen',bito_portal_private.exclusive_mandate_parties(p_object),
  'relatieOpties',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'label',r.label) order by r.label,r.id) from (select distinct r.id,coalesce(nullif(trim(r.bedrijfsnaam),''),'Relatie') label from public.relaties r join bito_portal_private.accounts a on a.relatie_id=r.id and a.status='goedgekeurd' join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and bito_portal_private.runtime_live_access(a.identity_issuer,a.identity_subject,lower(trim(c.email))) order by 2,1 limit 500) r),'[]'::jsonb),
  'accountOpties',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'label',a.label) order by a.label,a.id) from (select a.id,coalesce(nullif(trim(r.bedrijfsnaam),''),'Account')||' · '||left(a.id::text,8) label from bito_portal_private.accounts a join public.relaties r on r.id=a.relatie_id join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and bito_portal_private.runtime_live_access(a.identity_issuer,a.identity_subject,lower(trim(c.email))) where a.status='goedgekeurd' order by 2,1 limit 500) a),'[]'::jsonb))
  ||case when p.id is null then '{}'::jsonb else jsonb_build_object('kenmerken',facts,'mediaSelectie',media,'mediaVoorselectie',d.media_voorselectie,'voorwaarden',d.voorwaarden,'brochureStatus',(select j.status from bito_portal_private.brochure_jobs j where j.publication_id=p.id and j.revision=p.released_revision and p.status='gepubliceerd')) end;
end $$;
