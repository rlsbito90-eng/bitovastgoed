\set ON_ERROR_STOP on
begin;
do $fixture$
declare a constant uuid:='00000000-0000-4000-8000-000000000001';
 obj constant uuid:='20000000-0000-4000-8000-000000000161';
 p uuid; rev integer; party uuid; consent uuid; w jsonb; k text; body text; kind text;
begin
 if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;
 foreach k in array array['object_nda_c01_nl','buyer_fee_nl'] loop
  kind:=case when k='buyer_fee_nl' then 'buyer_fee' else 'object_nda_clause' end;
  body:=case when k='buyer_fee_nl' then 'Synthetic fee {{fee_percentage}}% ex btw' else 'Synthetic contact restriction' end;
  perform bito_portal_private.runtime_template_admin(a,jsonb_build_object('actie','opslaan','key',k,'expectedRevision',0,'kind',kind,'language','nl','title','Synthetic HTTP template','text',body));
  perform bito_portal_private.runtime_template_admin(a,jsonb_build_object('actie','beoordeling_registreren','key',k,'expectedRevision',1,'reviewer','Synthetic reviewer','reviewReference','Fixture only'));
  w:=bito_portal_private.runtime_template_admin(a,jsonb_build_object('actie','goedkeuren','key',k,'expectedRevision',1));
  perform bito_portal_private.runtime_document_release(a,k,1,(w->'laatsteVersie'->>'id')::uuid,null);
 end loop;
 select id,revision into strict p,rev from bito_portal_private.publications where object_id=obj;
 select relatie_id into strict party from bito_portal_private.accounts where identity_subject='http-approved';
 update public.objecten set status='beschikbaar',verkoper_relatie_id=party where id=obj;
 consent:=bito_portal_private.register_seller_permission(a,obj,null,party,'overeenkomst','fixture permission',now(),'besloten','regio',true,true,null,true);
 w:=bito_portal_private.runtime_internal_publication(a,obj,jsonb_build_object('objectId',obj,'actie','pauzeren','id',p,'expectedRevision',rev));
 perform bito_portal_private.register_exclusive_mandate(a,obj,null,consent,'publicatie',45,12,now(),null,'fixture mandate','','fixture proof',true);
end $fixture$;
commit;
