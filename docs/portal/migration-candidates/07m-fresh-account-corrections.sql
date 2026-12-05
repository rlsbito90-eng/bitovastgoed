-- Review-only fresh account correction and contact revocation commands.
create function bito_portal_private.runtime_request_onboarding_correction(p_actor uuid,p_cmd jsonb)
returns jsonb language plpgsql set search_path='' as $correct$
declare a bito_portal_private.accounts%rowtype; o bito_portal_private.onboarding_nda_evidence%rowtype; correction uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>4096 or (select count(*) from jsonb_object_keys(p_cmd))<>5 or not(p_cmd ?& array['accountId','expectedRevision','bewijs','reden','referentie']) or jsonb_typeof(p_cmd->'expectedRevision') is distinct from 'number' or jsonb_typeof(p_cmd->'reden') is distinct from 'string' or p_cmd->>'reden' not in ('partijgegevens','vertegenwoordiger','bevoegdheid','overig') or jsonb_typeof(p_cmd->'referentie') is distinct from 'string' or length(trim(p_cmd->>'referentie')) not between 1 and 500 then raise exception 'invalid_review';end if;
 perform pg_advisory_xact_lock(739128,1);
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.external_issuer=ac.identity_issuer where ac.id=(p_cmd->>'accountId')::uuid and ac.status='in_beoordeling' and ac.revision::text=p_cmd->>'expectedRevision' and ac.revision<2147483647 for update of ac;
 if not found then raise exception 'onboarding_review_conflict';end if;
 select * into o from bito_portal_private.onboarding_nda_evidence where account_id=a.id and account_revision=a.revision order by (version_id=(select v.id from bito_portal_private.terms_versions v where v.kind='platform_nda' and v.valid_from<=now() order by v.version_no desc limit 1)) desc nulls last,accepted_at desc,id desc limit 1;
 if not found or o.id::text is distinct from p_cmd->>'bewijs' or exists(select 1 from bito_portal_private.onboarding_nda_bindings b where b.registration_id=o.id) then raise exception 'onboarding_review_conflict';end if;
 insert into bito_portal_private.onboarding_corrections(account_id,registration_id,old_revision,new_revision,reason,reference,requested_by) values(a.id,o.id,a.revision,a.revision+1,p_cmd->>'reden',trim(p_cmd->>'referentie'),p_actor) returning id into correction;
 update bito_portal_private.accounts set revision=a.revision+1,updated_at=now() where id=a.id and revision=a.revision and status='in_beoordeling';
 if not found then raise exception 'onboarding_review_conflict';end if;
 insert into bito_portal_private.access_events(account_id,actor_user_id,event_type,account_revision,previous_status,new_status) values(a.id,p_actor,'registratie_correctie',a.revision+1,'in_beoordeling','in_beoordeling');
 return jsonb_build_object('accountId',a.id,'revision',a.revision+1,'status','in_beoordeling','vervangenBewijs',o.id,'correctie',correction);
end $correct$;

create function bito_portal_private.runtime_onboarding_review_identity(p_actor uuid,p_account uuid,p_revision integer)
returns jsonb language plpgsql stable set search_path='' as $identity$
declare a bito_portal_private.accounts%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.external_issuer=ac.identity_issuer where ac.id=p_account and ac.revision=p_revision and ac.status='in_beoordeling';
 if not found then raise exception 'onboarding_review_conflict';end if;
 return jsonb_build_object('issuer',a.identity_issuer,'subject',a.identity_subject);
end $identity$;

create function bito_portal_private.runtime_onboarding_review_read(p_actor uuid,p_account uuid)
returns jsonb language plpgsql stable set search_path='' as $read$
declare a bito_portal_private.accounts%rowtype; v bito_portal_private.terms_versions%rowtype; o bito_portal_private.onboarding_nda_evidence%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 select * into a from bito_portal_private.accounts where id=p_account and status='in_beoordeling';
 if not found then raise exception 'onboarding_review_conflict';end if;
 select * into v from bito_portal_private.terms_versions where kind='platform_nda' and valid_from<=now() order by version_no desc limit 1;
 select * into o from bito_portal_private.onboarding_nda_evidence where account_id=a.id and account_revision=a.revision order by (version_id=v.id) desc nulls last,accepted_at desc,id desc limit 1;
 return jsonb_build_object('accountId',a.id,'revision',a.revision,'bewijs',case when o.id is null then null else jsonb_build_object('id',o.id,'partij',o.party,'versie',o.version_id,'hash',o.terms_hash,'datum',o.accepted_at,'actueel',coalesce(o.version_id=v.id and o.terms_hash=v.terms_hash and (v.valid_until is null or v.valid_until>now()) and exists(select 1 from bito_portal_private.platform_document_activations x where x.terms_id=v.id) and not exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id),false)) end);
end $read$;

create function bito_portal_private.runtime_contact_control(p_actor uuid,p_relation uuid,p_contact uuid,p_revision integer,p_blocked boolean,p_reason text)
returns jsonb language plpgsql set search_path='' as $control$
declare current_revision integer; current_blocked boolean; a record; suspended integer:=0;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_relation is null or p_contact is null or p_revision is null or p_revision<0 or p_revision>=2147483647 or p_blocked is null or p_reason is null or length(btrim(p_reason)) not between 1 and 500 then raise exception 'invalid_contact_control';end if;
 -- Use the same transaction lock as verified account approval/reactivation.
 perform pg_advisory_xact_lock(739128,1);
 if not exists(select 1 from public.relatie_contactpersonen c join public.relaties r on r.id=c.relatie_id and r.soft_deleted_at is null where c.id=p_contact and r.id=p_relation) then raise exception 'contact_scope_conflict';end if;
 select revision,blocked into current_revision,current_blocked from bito_portal_private.contact_access_events where relation_id=p_relation and contact_id=p_contact order by revision desc limit 1;
 current_revision:=coalesce(current_revision,0);current_blocked:=coalesce(current_blocked,false);
 if p_revision<>current_revision or p_blocked=current_blocked then raise exception 'contact_control_conflict';end if;
 if p_blocked then
  for a in select ac.id,ac.revision from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.external_issuer=ac.identity_issuer where ac.relatie_id=p_relation and ac.contactpersoon_id=p_contact and ac.status='goedgekeurd' order by ac.id loop
   perform bito_portal_private.runtime_inbox_transition(p_actor,a.id,a.revision,'opschorten');
   suspended:=suspended+1;
  end loop;
 elsif exists(select 1 from bito_portal_private.accounts where relatie_id=p_relation and contactpersoon_id=p_contact and status='goedgekeurd') then raise exception 'contact_control_conflict';end if;
 insert into bito_portal_private.contact_access_events(relation_id,contact_id,revision,blocked,actor_id,reason)
 values(p_relation,p_contact,current_revision+1,p_blocked,p_actor,btrim(p_reason));
 -- Removing a contact block does NOT reactivate any account.
 return jsonb_build_object('relatieId',p_relation,'contactpersoonId',p_contact,'revision',current_revision+1,'geblokkeerd',p_blocked,'opgeschort',suspended);
end $control$;

create function bito_portal_private.runtime_contact_control_read(p_actor uuid,p_relation uuid,p_contact uuid)
returns jsonb language plpgsql stable set search_path='' as $read$
declare v integer; blocked boolean; n integer;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if not exists(select 1 from public.relatie_contactpersonen c join public.relaties r on r.id=c.relatie_id and r.soft_deleted_at is null where c.id=p_contact and r.id=p_relation) then raise exception 'contact_scope_conflict';end if;
 select revision,e.blocked into v,blocked from bito_portal_private.contact_access_events e where relation_id=p_relation and contact_id=p_contact order by revision desc limit 1;
 select count(*) into n from bito_portal_private.accounts a join bito_portal_private.settings s on s.singleton and s.external_issuer=a.identity_issuer where a.relatie_id=p_relation and a.contactpersoon_id=p_contact and a.status='goedgekeurd';
 return jsonb_build_object('relatieId',p_relation,'contactpersoonId',p_contact,'revision',coalesce(v,0),'geblokkeerd',coalesce(blocked,false),'goedgekeurd',n);
end $read$;

create or replace function bito_portal_private.runtime_onboarding_nda(p_issuer text,p_subject text,p_cmd jsonb)
returns jsonb language plpgsql set search_path='' as $onboarding$
declare a bito_portal_private.accounts%rowtype; v bito_portal_private.terms_versions%rowtype; e bito_portal_private.onboarding_nda_evidence%rowtype; act text:=p_cmd->>'actie'; correction_reason text;
begin
 if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>8192 then raise exception 'invalid_command';end if;
 if act='lezen' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>1 then raise exception 'invalid_command';end if;
 elsif act='bevestigen' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>7 or not(p_cmd ?& array['actie','versie','hash','accountRevision','partij','bevoegd','akkoord']) or p_cmd->'bevoegd' is distinct from 'true'::jsonb or p_cmd->'akkoord' is distinct from 'true'::jsonb or not bito_portal_private.valid_onboarding_party(p_cmd->'partij') or jsonb_typeof(p_cmd->'accountRevision') is distinct from 'number' then raise exception 'invalid_command';end if;
 else raise exception 'invalid_command';end if;
 perform pg_advisory_xact_lock(739128,1);
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.external_issuer=ac.identity_issuer
 where ac.identity_issuer=p_issuer and ac.identity_subject=p_subject and ac.status='in_beoordeling';
 if not found then raise exception 'account_not_available' using errcode='42501';end if;
 select * into v from bito_portal_private.terms_versions where kind='platform_nda' and valid_from<=now() order by version_no desc limit 1;
 if not found or not exists(select 1 from bito_portal_private.platform_document_activations x where x.terms_id=v.id) or (v.valid_until is not null and v.valid_until<=now()) or exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id) then raise exception 'terms_not_available';end if;
 select * into e from bito_portal_private.onboarding_nda_evidence where account_id=a.id and account_revision=a.revision and version_id=v.id;
 if act='bevestigen' then
  if p_cmd->>'versie' is distinct from v.id::text or p_cmd->>'hash' is distinct from v.terms_hash or p_cmd->>'accountRevision' is distinct from a.revision::text then raise exception 'terms_revision_conflict';end if;
  if e.id is not null and e.party is distinct from p_cmd->'partij' then raise exception 'onboarding_party_conflict';end if;
  if e.id is null then
   insert into bito_portal_private.onboarding_nda_evidence(account_id,account_revision,version_id,terms_hash,party,authority_attested)
   values(a.id,a.revision,v.id,v.terms_hash,p_cmd->'partij',true) returning * into e;
  end if;
 end if;
 if e.id is null then select c.reason into correction_reason from bito_portal_private.onboarding_corrections c where c.account_id=a.id and c.new_revision=a.revision;end if;
 return jsonb_build_object('status',case when e.id is null then 'akkoord_verplicht' else 'registratieakkoord' end,
 'accountRevision',a.revision,'versie',v.id,'nummer',v.version_no,'hash',v.terms_hash,'tekst',v.terms,'geldigTot',v.valid_until,'bewijs',e.id,'datum',e.accepted_at,'partij',e.party,'toegang',false)||case when correction_reason is not null then jsonb_build_object('correctieReden',correction_reason) else '{}'::jsonb end;
end $onboarding$;
revoke all on function bito_portal_private.runtime_request_onboarding_correction(uuid,jsonb),bito_portal_private.runtime_onboarding_review_identity(uuid,uuid,integer),bito_portal_private.runtime_onboarding_review_read(uuid,uuid),bito_portal_private.runtime_contact_control(uuid,uuid,uuid,integer,boolean,text),bito_portal_private.runtime_contact_control_read(uuid,uuid,uuid),bito_portal_private.runtime_onboarding_nda(text,text,jsonb) from public,anon,authenticated,service_role;
