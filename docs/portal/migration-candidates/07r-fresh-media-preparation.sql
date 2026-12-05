-- Review-only storage adapter boundary. The trusted worker must fetch the
-- exact CRM source and sanitize/validate the artifact before calling store.
-- Byte signatures here are defense in depth, NOT malware or PDF validation.
create function bito_portal_private.runtime_media_source(p_actor uuid,p_publication uuid,p_revision integer,p_source text,p_source_id uuid)
returns jsonb language plpgsql stable set search_path='' as $source$
declare p bito_portal_private.publications%rowtype; s record;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 select * into p from bito_portal_private.publications where id=p_publication and revision=p_revision and status in('concept','gepauzeerd');
 if not found then return null;end if;
 select * into s from bito_portal_private.crm_media_source(p.object_id,p_source,p_source_id);
 if not found then return null;end if;
 return jsonb_build_object('path',s.path,'kind',s.kind,'bytes',s.bytes,'sourceVersion',s.source_version);
end $source$;

create function bito_portal_private.runtime_store_prepared_media(p_actor uuid,p_publication uuid,p_revision integer,p_source text,p_source_id uuid,p_expected jsonb,p_mime text,p_data bytea)
returns uuid language plpgsql volatile set search_path='' as $store$
declare p bito_portal_private.publications%rowtype; s jsonb; a uuid; h bytea; k text;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_data is null or octet_length(p_data) not between 8 and 20971520 or p_expected is null or jsonb_typeof(p_expected)<>'object' then raise exception 'invalid_prepared_media';end if;
 select * into p from bito_portal_private.publications where id=p_publication and revision=p_revision and status in('concept','gepauzeerd') for share;
 if not found then raise exception 'publication_revision_conflict';end if;
 perform pg_advisory_xact_lock(hashtextextended(p.object_id::text,739127));
 s:=bito_portal_private.runtime_media_source(p_actor,p_publication,p_revision,p_source,p_source_id);
 if s is null or s is distinct from p_expected then raise exception 'media_source_denied';end if;
 k:=s->>'kind';
 if not coalesce(case p_mime
  when 'image/png' then p_source='foto' and substring(p_data from 1 for 8)=decode('89504e470d0a1a0a','hex')
  when 'image/jpeg' then p_source='foto' and substring(p_data from 1 for 3)=decode('ffd8ff','hex')
  when 'image/webp' then p_source='foto' and substring(p_data from 1 for 4)=convert_to('RIFF','UTF8') and substring(p_data from 9 for 4)=convert_to('WEBP','UTF8')
  when 'application/pdf' then p_source='document' and substring(p_data from 1 for 5)=convert_to('%PDF-','UTF8')
  else false end,false) then raise exception 'invalid_prepared_media';end if;
 h:=sha256(p_data);
 select id into a from bito_portal_private.prepared_media where object_id=p.object_id and bron=p_source and bron_id=p_source_id and active and mime=p_mime and media_type=k and digest=h and bito_portal_private.prepared_media_source_current(id,p.object_id,h);
 if a is not null then return a;end if;
 update bito_portal_private.prepared_media set active=false where object_id=p.object_id and bron=p_source and bron_id=p_source_id and active;
 insert into bito_portal_private.prepared_media(object_id,bron,bron_id,media_type,mime,data) values(p.object_id,p_source,p_source_id,k,p_mime,p_data) returning id into a;
 insert into bito_portal_private.prepared_media_source_bindings(asset_id,source_path,source_kind,source_bytes,source_version,prepared_digest)
 values(a,s->>'path',k,(s->>'bytes')::bigint,(s->>'sourceVersion')::timestamptz,h);
 return a;
end $store$;
revoke all on function bito_portal_private.runtime_media_source(uuid,uuid,integer,text,uuid),bito_portal_private.runtime_store_prepared_media(uuid,uuid,integer,text,uuid,jsonb,text,bytea) from public,anon,authenticated,service_role;
