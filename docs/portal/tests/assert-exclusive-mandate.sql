\set ON_ERROR_STOP on
begin;
do $$
declare a constant uuid:='00000000-0000-4000-8000-000000000001';o constant uuid:='20000000-0000-4000-8000-000000000161'; r uuid; p uuid; s uuid; m uuid; rev integer; w jsonb; x jsonb; media_id uuid; nda_hash text; issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1'; subject constant text:='http-approved'; original_end timestamptz; original_start timestamptz; old_rev integer; old_media uuid; old_nda uuid; old_fee uuid; fee_hash text; proof jsonb;
begin
 select id,revision into strict p,rev from bito_portal_private.publications where object_id=o;
 -- Prior synthetic release is deliberately not grandfathered.
 if bito_portal_private.exclusive_release_active(p,rev) then raise exception 'Legacy bypass';end if;
 if exists(select 1 from bito_portal_private.runtime_offers('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved',null,p,1)) then raise exception 'Unmandated release visible';end if;
 update public.objecten set status='beschikbaar' where id=o;
 select relatie_id into strict r from bito_portal_private.accounts where identity_subject='http-approved';
 update public.objecten set verkoper_relatie_id=r where id=o;
 -- Synthetic party, not a live seller. Independent written consent fixture.
 s:=bito_portal_private.register_seller_permission(a,o,null,r,'overeenkomst','fixture permission',now(),'besloten','regio',true,true,null,true);
 w:=bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'actie','pauzeren','id',p,'expectedRevision',rev));
 rev:=(w->'concept'->>'revision')::int;
 begin perform bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'actie','publiceren','id',p,'expectedRevision',rev));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'exclusive_mandate_required' then raise;end if;end;
 begin perform bito_portal_private.register_exclusive_mandate(a,o,null,s,'publicatie',45,12,now(),now()+interval '14 days','fixture exact terms','','fixture written proof',false);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'written_mandate_required' then raise;end if;end;
 m:=bito_portal_private.register_exclusive_mandate(a,o,null,s,'publicatie',45,12,now()-interval '10 days',null,'fixture exact terms','fixture exceptions','fixture written proof',true);
 -- A missed internal seven-day target has no effect on the release gate.
 if bito_portal_private.exclusive_mandate_status(o)->>'status' is distinct from 'akkoord' then raise exception 'Internal target expired mandate';end if;
 -- Only an explicitly agreed hard deadline can prevent the first release.
 update bito_portal_private.exclusive_mandates set publish_by=now()-interval '1 day' where id=m;
 if bito_portal_private.exclusive_mandate_status(o)->>'status' is distinct from 'verlopen' then raise exception 'Hard deadline ignored';end if;
 begin perform bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'actie','publiceren','id',p,'expectedRevision',rev));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'exclusive_mandate_required' then raise;end if;end;
 -- Reset synthetic fixture only; actual agreements are never silently edited.
 update bito_portal_private.exclusive_mandates set publish_by=null where id=m;
 if bito_portal_private.exclusive_mandate_status(o)->>'status' is distinct from 'akkoord' then raise exception 'Mandate not ready';end if;
 w:=bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'actie','publiceren','id',p,'expectedRevision',rev));
 rev:=(w->'concept'->>'revision')::int;
 if w->'mandaat'->>'status' is distinct from 'actief' or not bito_portal_private.exclusive_release_active(p,rev) then raise exception 'Release not pinned';end if;
 if not exists(select 1 from bito_portal_private.runtime_locked_offers('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved',null,p,1)) then raise exception 'New release NDA gate missing';end if;
 if not exists(select 1 from bito_portal_private.exclusive_mandates where id=m and ends_at=((first_release_at at time zone 'Europe/Amsterdam')+interval '45 days') at time zone 'Europe/Amsterdam') then raise exception 'Duration mismatch';end if;
 -- Establish a real authorized download before checking denial; a negative
 -- test without this control could pass merely because the artifact is absent.
 select hash into strict nda_hash from bito_portal_private.agreement_terms(issuer,subject,p,rev,'nda');
 perform bito_portal_private.runtime_agreement_api(issuer,subject,jsonb_build_object('actie','bevestigen','id',p,'revision',rev,'kind','nda','hash',nda_hash,'bevoegd',true,'akkoord',true));
 insert into bito_portal_private.released_brochures(publication_id,revision,data) values(p,rev,convert_to('%PDF-mandate-fixture','UTF8'));
 select id into strict media_id from bito_portal_private.runtime_media_manifest(issuer,subject,p,rev);
 if not exists(select 1 from bito_portal_private.runtime_media_bytes(issuer,subject,p,rev,media_id) where mime='image/png' and data=(select data from bito_portal_private.prepared_media where id='30000000-0000-4000-8000-000000000061' and mime='image/png')) or not exists(select 1 from bito_portal_private.runtime_brochure(issuer,subject,p,rev) where data=convert_to('%PDF-mandate-fixture','UTF8')) then raise exception 'Authorized download positive control failed';end if;
 -- Temporary seller-consent withdrawal in disposable fixture only.
 update bito_portal_private.seller_permissions set revoked_at=now(),revoked_by=a,revoke_reason='fixture consent withdrawal' where id=s;
 if exists(select 1 from bito_portal_private.runtime_media_manifest(issuer,subject,p,rev)) or exists(select 1 from bito_portal_private.runtime_media_bytes(issuer,subject,p,rev,media_id)) or exists(select 1 from bito_portal_private.runtime_brochure(issuer,subject,p,rev)) then raise exception 'Withdrawn consent allowed old download';end if;
 update bito_portal_private.seller_permissions set revoked_at=null,revoked_by=null,revoke_reason=null where id=s;
 select first_release_at,ends_at into original_start,original_end from bito_portal_private.exclusive_mandates where id=m;
 if not exists(select 1 from bito_portal_private.runtime_brochure(issuer,subject,p,rev)) then raise exception 'Fixture recovery failed';end if;
 -- Re-publication requires acceptance of the exact new revision, even when
 -- the NDA/fee text did not change. Historical proofs must remain untouched.
 old_rev:=rev;old_media:=media_id;
 select id into strict old_nda from bito_portal_private.agreement_acceptances where publication_id=p and revision=old_rev and kind='nda';
 select hash into strict fee_hash from bito_portal_private.agreement_terms(issuer,subject,p,old_rev,'fee');
 proof:=bito_portal_private.runtime_agreement_api(issuer,subject,jsonb_build_object('actie','bevestigen','id',p,'revision',old_rev,'kind','fee','hash',fee_hash,'bevoegd',true,'akkoord',true));
 old_fee:=(proof->>'bewijs')::uuid;
 if bito_portal_private.agreement_status(issuer,subject,p,old_rev,'bod') is distinct from 'toegestaan' then raise exception 'Initial fee acceptance not applied';end if;
 w:=bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'actie','pauzeren','id',p,'expectedRevision',rev));
 rev:=(w->'concept'->>'revision')::int;
 if exists(select 1 from bito_portal_private.runtime_brochure(issuer,subject,p,old_rev)) then raise exception 'Paused publication allowed old brochure';end if;
 w:=bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'actie','publiceren','id',p,'expectedRevision',rev));
 rev:=(w->'concept'->>'revision')::int;
 if rev<=old_rev or not exists(select 1 from bito_portal_private.exclusive_mandates where id=m and first_release_at=original_start and ends_at=original_end) then raise exception 'Republication reset mandate period';end if;
 insert into bito_portal_private.released_brochures(publication_id,revision,data) values(p,rev,convert_to('%PDF-mandate-fixture-new','UTF8'));
 select id into strict media_id from bito_portal_private.media_releases where publication_id=p and revision=rev;
 if bito_portal_private.agreement_status(issuer,subject,p,rev,'bod') is distinct from 'nda_verplicht' or exists(select 1 from bito_portal_private.runtime_media_bytes(issuer,subject,p,rev,media_id)) or exists(select 1 from bito_portal_private.runtime_brochure(issuer,subject,p,rev)) then raise exception 'Previous acceptance leaked into new revision';end if;
 if bito_portal_private.agreement_status(issuer,subject,p,old_rev,'bod') is distinct from 'geen_toegang' or exists(select 1 from bito_portal_private.runtime_media_bytes(issuer,subject,p,old_rev,old_media)) or exists(select 1 from bito_portal_private.runtime_brochure(issuer,subject,p,old_rev)) then raise exception 'Old revision remains accessible';end if;
 select hash into strict nda_hash from bito_portal_private.agreement_terms(issuer,subject,p,rev,'nda');
 perform bito_portal_private.runtime_agreement_api(issuer,subject,jsonb_build_object('actie','bevestigen','id',p,'revision',rev,'kind','nda','hash',nda_hash,'bevoegd',true,'akkoord',true));
 if bito_portal_private.agreement_status(issuer,subject,p,rev,'bod') is distinct from 'fee_verplicht' or not exists(select 1 from bito_portal_private.runtime_brochure(issuer,subject,p,rev)) then raise exception 'New NDA or fee gate incorrect';end if;
 select hash into strict fee_hash from bito_portal_private.agreement_terms(issuer,subject,p,rev,'fee');
 perform bito_portal_private.runtime_agreement_api(issuer,subject,jsonb_build_object('actie','bevestigen','id',p,'revision',rev,'kind','fee','hash',fee_hash,'bevoegd',true,'akkoord',true));
 if bito_portal_private.agreement_status(issuer,subject,p,rev,'bod') is distinct from 'toegestaan' or (select count(*) from bito_portal_private.agreement_acceptances where id in (old_nda,old_fee) and revision=old_rev)<>2 then raise exception 'New fee acceptance or historical proof invalid';end if;
 -- Simulate expiration without changing object/pipeline state.
 update bito_portal_private.exclusive_mandates set first_release_at=now()-interval '46 days',ends_at=now()-interval '1 day' where id=m;
 if bito_portal_private.exclusive_release_active(p,rev) or exists(select 1 from bito_portal_private.runtime_locked_offers('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved',null,p,1)) or bito_portal_private.agreement_status('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved',p,rev,'bod')<>'geen_toegang' then raise exception 'Expired access';end if;
 if exists(select 1 from bito_portal_private.runtime_media_manifest(issuer,subject,p,rev)) or exists(select 1 from bito_portal_private.runtime_media_bytes(issuer,subject,p,rev,media_id)) or exists(select 1 from bito_portal_private.runtime_brochure(issuer,subject,p,rev)) then raise exception 'Expired mandate allowed old download';end if;
 -- Restore synthetic dates to independently exercise explicit termination.
 update bito_portal_private.exclusive_mandates set first_release_at=original_start,ends_at=original_end where id=m;
 if not exists(select 1 from bito_portal_private.runtime_media_bytes(issuer,subject,p,rev,media_id)) then raise exception 'Termination positive control failed';end if;
 perform bito_portal_private.revoke_exclusive_mandate(a,o,m,'fixture termination');
 if exists(select 1 from bito_portal_private.runtime_media_manifest(issuer,subject,p,rev)) or exists(select 1 from bito_portal_private.runtime_media_bytes(issuer,subject,p,rev,media_id)) or exists(select 1 from bito_portal_private.runtime_brochure(issuer,subject,p,rev)) then raise exception 'Terminated mandate allowed old download';end if;
 if not exists(select 1 from bito_portal_private.publications where id=p and status='gepauzeerd') or not exists(select 1 from public.objecten where id=o and status='beschikbaar') or not exists(select 1 from bito_portal_private.interest_events where publication_id=p) then raise exception 'Termination altered internal dossier';end if;
 if has_function_privilege('portal_ci_agreement_user','bito_portal_private.register_exclusive_mandate(uuid,uuid,uuid,uuid,text,integer,integer,timestamptz,timestamptz,text,text,text,boolean)','EXECUTE') or has_table_privilege('portal_ci_mandate_writer','bito_portal_private.exclusive_mandates','SELECT,INSERT,UPDATE') then raise exception 'Mandate boundary';end if;
end $$;
rollback;
select 'PASS: mandatory exact mandate, publication term, expiry, revocation, old download denial, revision-bound agreements and dossier preservation' as result;
