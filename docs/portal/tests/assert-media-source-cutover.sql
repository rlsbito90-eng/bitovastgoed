\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Supply actual-shaped metadata for the reviewed synthetic PNG, never a real
-- CRM file. The fixture owner is the only writer of this source binding.
insert into public.object_fotos(id,label,object_id,storage_path,is_plattegrond,bestandsgrootte_bytes)
 select a.bron_id,'Synthetic reviewed photo',a.object_id,a.object_id::text||'/fotos/synthetic.png',false,octet_length(a.data)
 from bito_portal_private.prepared_media a where a.object_id='20000000-0000-4000-8000-000000000161' and a.bron='foto' and a.active
 on conflict(id) do update set object_id=excluded.object_id,storage_path=excluded.storage_path,is_plattegrond=excluded.is_plattegrond,bestandsgrootte_bytes=excluded.bestandsgrootte_bytes;
insert into bito_portal_private.prepared_media_source_bindings(asset_id,source_path,source_kind,source_bytes,source_version,prepared_digest)
 select a.id,s.path,s.kind,s.bytes,s.source_version,a.digest from bito_portal_private.prepared_media a
 cross join lateral bito_portal_private.crm_media_source(a.object_id,a.bron,a.bron_id) s
 where a.object_id='20000000-0000-4000-8000-000000000161' and a.bron='foto' and a.active;
commit;

begin;
do $test$
declare obj constant uuid:='20000000-0000-4000-8000-000000000161';
 issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
 sub constant text:='synthetic-verified-source-http'; email constant text:='legal-source@example.invalid';
 p uuid; rev integer; a uuid; src uuid; dig bytea; mid uuid; w jsonb; old_path text; old_version timestamptz;
 actor constant uuid:='00000000-0000-4000-8000-000000000001'; cfg integer; paused_revision integer;
 doc constant uuid:='60000000-0000-4000-8000-000000000199';
begin
 select id,released_revision into strict p,rev from bito_portal_private.publications where object_id=obj;
 select a1.id,a1.bron_id,a1.digest,m.id into strict a,src,dig,mid from bito_portal_private.media_releases m join bito_portal_private.prepared_media a1 on a1.id=m.asset_id where m.publication_id=p and m.revision=rev and m.hoofdfoto;
 select storage_path,updated_at into strict old_path,old_version from public.object_fotos where id=src;
 if not bito_portal_private.prepared_media_source_current(a,obj,dig) or bito_portal_private.prepared_media_source_current(a,gen_random_uuid(),dig) then raise exception 'Source binding scope incorrect';end if;
 w:=bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','lezen','soort','object_nda','id',p,'revision',rev));
 perform bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','bevestigen','soort','object_nda','id',p,'revision',rev,'versie',w->>'versie','hash',w->>'hash','bevoegd',true,'akkoord',true));
 if not exists(select 1 from bito_portal_private.runtime_v1_media(issuer,sub,email,p,rev,mid) x where sha256(x.data)=dig) or bito_portal_private.runtime_brochure_input(p,rev) is null then raise exception 'Valid reviewed asset unavailable';end if;
 insert into bito_portal_private.released_brochures(publication_id,revision,data) values(p,rev,convert_to('%PDF-source-cutover-fixture','UTF8')) on conflict do nothing;
 if not exists(select 1 from bito_portal_private.runtime_v1_brochure(issuer,sub,email,p,rev)) then raise exception 'Valid brochure unavailable';end if;
 update public.object_fotos set updated_at=old_version+interval '1 second' where id=src;
 if bito_portal_private.prepared_media_source_current(a,obj,dig) or exists(select 1 from bito_portal_private.runtime_v1_media(issuer,sub,email,p,rev,mid)) or exists(select 1 from bito_portal_private.runtime_v1_brochure(issuer,sub,email,p,rev)) or bito_portal_private.runtime_brochure_input(p,rev) is not null then raise exception 'Changed source version retained file or brochure access';end if;
 select revision into strict cfg from bito_portal_private.object_terms_configs where publication_id=p;
 w:=bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('actie','pauzeren','objectId',obj,'id',p,'expectedRevision',rev));
 paused_revision:=(w->'concept'->>'revision')::integer;
 begin
  perform bito_portal_private.runtime_save_media(actor,p,paused_revision,jsonb_build_array(jsonb_build_object('bron','foto','bronId',src,'type','foto','titel','Synthetic source','hoofdfoto',true)),true);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'media_source_denied' then raise;end if;end;
 begin
  perform bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('actie','publiceren','objectId',obj,'id',p,'expectedRevision',paused_revision,'expectedConfigRevision',cfg));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'media_review_outdated' then raise;end if;end;
 if (select revision from bito_portal_private.publications where id=p)<>paused_revision or (select status from bito_portal_private.publications where id=p)<>'gepauzeerd' then raise exception 'Rejected source change mutated publication';end if;
 update public.object_fotos set updated_at=old_version,storage_path=obj::text||'/fotos/../synthetic.png' where id=src;
 if bito_portal_private.prepared_media_source_current(a,obj,dig) then raise exception 'Unsafe source path accepted';end if;
 update public.object_fotos set storage_path=old_path,is_plattegrond=true where id=src;
 if bito_portal_private.prepared_media_source_current(a,obj,dig) then raise exception 'Changed source classification accepted';end if;
 update public.object_fotos set is_plattegrond=false where id=src;
 if not bito_portal_private.prepared_media_source_current(a,obj,dig) then raise exception 'Restored synthetic source not recognized';end if;
 insert into public.object_documenten(id,label,object_id,storage_path,documenttype,vertrouwelijk,mime_type,bestandsgrootte_bytes,bestandsnaam) values(doc,'Synthetic plan',obj,obj::text||'/documenten/plan.pdf','plattegrond',false,'application/pdf',120,'plan.pdf');
 if not bito_portal_private.crm_media_selection_allowed(obj,'document',doc,'plattegrond') then raise exception 'Valid plan denied';end if;
 update public.object_documenten set vertrouwelijk=true where id=doc;
 if bito_portal_private.crm_media_selection_allowed(obj,'document',doc,'plattegrond') then raise exception 'Confidential plan allowed';end if;
 update public.object_documenten set vertrouwelijk=false,documenttype='informatiememorandum',bestandsnaam='IM.pdf' where id=doc;
 if bito_portal_private.crm_media_selection_allowed(obj,'document',doc,'document') then raise exception 'Internal IM allowed';end if;
 if has_function_privilege('authenticated','bito_portal_private.prepared_media_source_current(uuid,uuid,bytea)','EXECUTE') or has_table_privilege('portal_ci_v1_offer_reader','bito_portal_private.prepared_media_source_bindings','SELECT') then raise exception 'Source metadata exposed';end if;
end $test$;
rollback;
select 'PASS: reviewed source binding, changed source blocks bytes and brochure, source classification and IM confidentiality' as result;
