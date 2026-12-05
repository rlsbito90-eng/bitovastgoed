\set ON_ERROR_STOP on
begin;
insert into public.relaties(id,label) values('30000000-0000-4000-8000-000000000181','Seller fixture');
insert into public.objecten(id,label,status,portal_ci_beschikbaar,verkoper_relatie_id) values('20000000-0000-4000-8000-000000000181','Object fixture','beschikbaar',true,'30000000-0000-4000-8000-000000000181');
insert into public.relatie_contactpersonen(id,relatie_id,label,email) values('40000000-0000-4000-8000-000000000181','30000000-0000-4000-8000-000000000181','Contact fixture','seller@example.invalid');
do $$
declare a constant uuid:='00000000-0000-4000-8000-000000000001';o constant uuid:='20000000-0000-4000-8000-000000000181';h text:=repeat('a',64);w jsonb;v jsonb;b jsonb;id uuid;hash text;
begin
 v:=jsonb_build_object('object','Object fixture','vorm','publicatie','dagen',45,'nawerkingMaanden',12,'uiterlijkPubliceren',(now() at time zone 'Europe/Amsterdam')::date+14,'tekst','Exact fixture terms','uitzonderingen','','niveau','besloten','locatie','regio','media','{"fotos":false,"documenten":false}'::jsonb);
 w:=bito_portal_private.runtime_mandate_invites(a,jsonb_build_object('actie','uitnodigen','objectId',o,'expectedMandate',null,'partijId','30000000-0000-4000-8000-000000000181','contactId','40000000-0000-4000-8000-000000000181','voorwaarden',v,'gecontroleerd',true),h);
 id:=(w->'uitnodigingen'->0->>'id')::uuid;
 if w->'uitnodigingen'->0->>'status'<>'open' or w::text like '%'||h||'%' then raise exception 'Invalid invite or token hash disclosure';end if;
 b:=bito_portal_private.runtime_seller_mandate_link(h,'{"actie":"lezen"}');hash:=b->>'hash';
 if b->>'status'<>'open' or b->'voorwaarden'->>'tekst'<>'Exact fixture terms' then raise exception 'Wrong snapshot';end if;
 begin perform bito_portal_private.runtime_seller_mandate_link(h,jsonb_build_object('actie','bevestigen','hash',repeat('b',64),'naam','Contact fixture','bevoegd',true,'akkoord',true));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'link_not_available' then raise;end if;end;
 b:=bito_portal_private.runtime_seller_mandate_link(h,jsonb_build_object('actie','bevestigen','hash',hash,'naam','Contact fixture','bevoegd',true,'akkoord',true));
 if b->>'status'<>'ontvangen' or bito_portal_private.exclusive_mandate_status(o)->>'status'<>'ontbreekt' then raise exception 'Automatic activation';end if;
 if bito_portal_private.runtime_seller_mandate_link(h,'{"actie":"lezen"}')<>b then raise exception 'Receipt mismatch';end if;
 w:=bito_portal_private.runtime_mandate_invites(a,jsonb_build_object('actie','beoordelen','objectId',o,'inviteId',id,'hash',hash,'bevoegdheidGecontroleerd',true),null);
 if w->'uitnodigingen'->0->>'status'<>'goedgekeurd' or bito_portal_private.exclusive_mandate_status(o)->>'status'<>'akkoord' then raise exception 'Review not registered';end if;
 if has_table_privilege('portal_ci_mandate_link_user','bito_portal_private.mandate_invites','SELECT,INSERT,UPDATE') or has_function_privilege('portal_ci_mandate_link_user','bito_portal_private.runtime_mandate_invites(uuid,jsonb,text)','EXECUTE') then raise exception 'Seller role boundary';end if;
end $$;
rollback;
select 'PASS: scoped invite, immutable terms, receipt and manual authority review' as result;
