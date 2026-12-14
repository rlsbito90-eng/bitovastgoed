-- Disposable review: verified seller can submit without dossier approval.
-- No seller may infer duplicate/relationship data or create CRM objects directly.
do $$ begin if current_database()<>'portal_ci' or to_regnamespace('seller_v3_fixture') is null then raise exception 'Disposable seller rehearsal required';end if;end $$;
create table seller_v3_review.intakes(
 id uuid primary key default gen_random_uuid(),issuer text not null,subject uuid not null,email text not null,request_id uuid not null,
 gegevens jsonb not null,status text not null default 'ontvangen' check(status in ('ontvangen','verwerkt','afgewezen')),
 received_at timestamptz not null default clock_timestamp(),reviewed_at timestamptz,reviewed_by uuid,
 relation_created boolean not null default false,
 object_id uuid references public.objecten(id),relation_id uuid references public.relaties(id),contact_id uuid references public.relatie_contactpersonen(id),
 unique(issuer,subject,request_id)
);
alter table seller_v3_review.intakes enable row level security;
revoke all on seller_v3_review.intakes from public;
create function seller_v3_review.intake_identity(p_issuer text,p_subject uuid,p_email text) returns boolean language sql stable set search_path='' as $$
 select p_issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1' and p_subject is not null and p_email=lower(trim(p_email)) and length(p_email) between 3 and 254
 and not exists(select 1 from seller_v3_review.accounts a where a.issuer=p_issuer and a.subject=p_subject and (a.status<>'approved' or a.verified_email<>p_email or not seller_v3_review.contact_ok(a.relation_id,a.contact_id,p_email)))
$$;
create function seller_v3_review.intake_address(p_text text) returns text language sql immutable set search_path='' as $$
 select regexp_replace(lower(coalesce(p_text,'')),'[^[:alnum:]]','','g')
$$;
create function seller_v3_review.intake_matches(p_data jsonb) returns table(id uuid,titel text,archief boolean) language sql stable set search_path='' as $$
 select o.id,left(o.objectnaam,160),o.is_archived or o.soft_deleted_at is not null from public.objecten o
 where seller_v3_review.intake_address(o.postcode)=seller_v3_review.intake_address(p_data->>'postcode')
 and seller_v3_review.intake_address(o.adres)=seller_v3_review.intake_address(p_data->>'adres')
 order by o.id
$$;
create function seller_v3_review.intake_contacts(p_email text) returns table(relatie_id uuid,contact_id uuid,relatie text,contact text) language sql stable set search_path='' as $$
 select r.id,c.id,left(r.bedrijfsnaam,200),left(c.naam,200) from public.relaties r join public.relatie_contactpersonen c on c.relatie_id=r.id
 where seller_v3_review.contact_ok(r.id,c.id,p_email) order by r.id,c.id
$$;
create function seller_v3_review.submit_intake(p_issuer text,p_subject uuid,p_email text,p_request uuid,p_data jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare old seller_v3_review.intakes%rowtype; result uuid; k text; lim numeric;
begin
 if seller_v3_review.intake_identity(p_issuer,p_subject,p_email) is distinct from true or p_request is null then raise exception 'intake_denied' using errcode='42501';end if;
 if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>10000 or not(p_data ?& array['titel','adres','postcode','plaats','type','vraagprijs','jaarhuur','oppervlakte','verhuur','rol','portefeuille','transformatie','toelichting']) or (select count(*) from jsonb_object_keys(p_data))<>(13+(case when p_data?'contactgegevens' then 1 else 0 end)) then raise exception 'invalid_intake';end if;
 foreach k in array array['titel','adres','postcode','plaats','type','verhuur','rol','toelichting'] loop if jsonb_typeof(p_data->k) is distinct from 'string' or trim(p_data->>k)<>p_data->>k then raise exception 'invalid_intake';end if;end loop;
 if length(p_data->>'titel') not between 1 and 160 or length(p_data->>'adres') not between 3 and 160 or seller_v3_review.intake_address(p_data->>'adres')='' or p_data->>'postcode' !~ '^[1-9][0-9]{3}[A-Z]{2}$' or length(p_data->>'plaats') not between 1 and 100 or length(p_data->>'toelichting')>2000
 or p_data->>'type' not in ('wonen','winkels','bedrijfshallen','logistiek','industrieel','kantoren','hotels','zorgvastgoed','mixed_use','ontwikkellocatie') or p_data->>'verhuur' not in ('verhuurd','leeg','gedeeltelijk','onbekend') or p_data->>'rol' not in ('eigenaar','vertegenwoordiger','aanbieder') or jsonb_typeof(p_data->'portefeuille')<>'boolean' or jsonb_typeof(p_data->'transformatie')<>'boolean' then raise exception 'invalid_intake';end if;
 if p_data?'contactgegevens' then
  if jsonb_typeof(p_data->'contactgegevens') is distinct from 'object' or not ((p_data->'contactgegevens') ?& array['naam','bedrijf','telefoon']) or (select count(*) from jsonb_object_keys(p_data->'contactgegevens'))<>3 then raise exception 'invalid_intake';end if;
  if jsonb_typeof(p_data->'contactgegevens'->'naam') is distinct from 'string' or length(trim(p_data->'contactgegevens'->>'naam')) not between 1 and 160 then raise exception 'invalid_intake';end if;
  foreach k in array array['bedrijf','telefoon'] loop
   if jsonb_typeof(p_data->'contactgegevens'->k) not in ('string','null') or length(coalesce(p_data->'contactgegevens'->>k,''))>(case when k='bedrijf' then 160 else 40 end) then raise exception 'invalid_intake';end if;
  end loop;
 end if;
 foreach k in array array['vraagprijs','jaarhuur','oppervlakte'] loop
  if jsonb_typeof(p_data->k) not in ('number','null') then raise exception 'invalid_intake';end if;
  if jsonb_typeof(p_data->k)='number' then
   lim:=(p_data->>k)::numeric;
   if lim>(case k when 'vraagprijs' then 10000000000 when 'jaarhuur' then 1000000000 else 10000000 end) or lim<0 or (k<>'jaarhuur' and lim=0) or (k<>'oppervlakte' and lim<>trunc(lim)) then raise exception 'invalid_intake';end if;
  end if;
 end loop;
 perform pg_advisory_xact_lock(hashtextextended(p_issuer||':'||p_subject::text,741852964));
 select * into old from seller_v3_review.intakes where issuer=p_issuer and subject=p_subject and request_id=p_request;
 if found then if old.email<>p_email or old.gegevens<>p_data then raise exception 'intake_conflict' using errcode='23505';end if;return old.id;end if;
 if (select count(*) from seller_v3_review.intakes where issuer=p_issuer and subject=p_subject and received_at>now()-interval '24 hours')>=20 then raise exception 'intake_limit';end if;
 insert into seller_v3_review.intakes(issuer,subject,email,request_id,gegevens) values(p_issuer,p_subject,p_email,p_request,p_data) returning id into result;return result;
end $$;
create function seller_v3_review.own_intakes(p_issuer text,p_subject uuid,p_email text) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if seller_v3_review.intake_identity(p_issuer,p_subject,p_email) is distinct from true then raise exception 'intake_denied' using errcode='42501';end if;
 return (with x as (select *,row_number() over(order by received_at desc,id) n from seller_v3_review.intakes where issuer=p_issuer and subject=p_subject and email=p_email order by received_at desc,id limit 51)
 select jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object('id',id,'titel',gegevens->>'titel','status',status,'datum',to_char(received_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) order by n) filter(where n<=50),'[]'::jsonb),'meer',count(*)>50) from x);
end $$;
-- Conservative internal candidate guard: any matching legacy relation/contact email,
-- supplied company/person name or normalized phone requires existing CRM review.
-- Never use fuzzy matches as proof of identity.
create function seller_v3_review.can_create_intake_relation(p_email text,p_data jsonb) returns boolean language sql stable set search_path='' as $$
 select nullif(trim(p_data->'contactgegevens'->>'naam'),'') is not null
 and not exists(select 1 from public.relaties r where lower(trim(r.email))=p_email
 or lower(trim(r.bedrijfsnaam))=lower(trim(coalesce(nullif(p_data->'contactgegevens'->>'bedrijf',''),p_data->'contactgegevens'->>'naam')))
 or (length(regexp_replace(coalesce(p_data->'contactgegevens'->>'telefoon',''),'[^0-9]','','g'))>=7 and regexp_replace(coalesce(r.telefoon,''),'[^0-9]','','g')=regexp_replace(p_data->'contactgegevens'->>'telefoon','[^0-9]','','g')))
 and not exists(select 1 from public.relatie_contactpersonen c where lower(trim(c.email))=p_email
 or (length(regexp_replace(coalesce(p_data->'contactgegevens'->>'telefoon',''),'[^0-9]','','g'))>=7 and regexp_replace(coalesce(c.telefoon,''),'[^0-9]','','g')=regexp_replace(p_data->'contactgegevens'->>'telefoon','[^0-9]','','g')))
$$;
revoke all on function seller_v3_review.can_create_intake_relation(text,jsonb) from public;
create function seller_v3_review.admin_intakes(p_actor uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not seller_v3_review.admin_ok(p_actor) then raise exception 'admin_required' using errcode='42501';end if;
 return (with x as (select *,row_number() over(order by (status='ontvangen') desc,received_at desc,id) n from seller_v3_review.intakes order by (status='ontvangen') desc,received_at desc,id limit 51)
 select jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object('id',x.id,'subject',x.subject,'email',x.email,'gegevens',x.gegevens,'status',x.status,'datum',to_char(x.received_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'objectId',x.object_id,'nieuweRelatieMogelijk',x.status='ontvangen' and seller_v3_review.can_create_intake_relation(x.email,x.gegevens),
 'relaties',coalesce((select jsonb_agg(jsonb_build_object('relatieId',c.relatie_id,'contactId',c.contact_id,'relatie',c.relatie,'contact',c.contact)) from (select * from seller_v3_review.intake_contacts(x.email) limit 50)c),'[]'::jsonb),
 'objecten',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'titel',m.titel,'archief',m.archief)) from (select * from seller_v3_review.intake_matches(x.gegevens) limit 50)m),'[]'::jsonb),
 'meerMatches',(select count(*) from (select 1 from seller_v3_review.intake_contacts(x.email) limit 51)c)>50 or (select count(*) from (select 1 from seller_v3_review.intake_matches(x.gegevens) limit 51)m)>50) order by n) filter(where n<=50),'[]'::jsonb),'meer',count(*)>50) from x);
end $$;
create function seller_v3_review.process_intake(p_actor uuid,p_intake uuid,p_subject uuid,p_email text,p_relation uuid,p_contact uuid,p_object uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare i seller_v3_review.intakes%rowtype; result uuid; typed public.objecten%rowtype;
begin
 if not seller_v3_review.admin_ok(p_actor) then raise exception 'admin_required' using errcode='42501';end if;
 select * into i from seller_v3_review.intakes where id=p_intake for update;
 if not found or i.subject<>p_subject or i.email<>p_email or seller_v3_review.intake_identity(i.issuer,p_subject,p_email) is distinct from true or not seller_v3_review.contact_ok(p_relation,p_contact,p_email) then raise exception 'intake_denied' using errcode='42501';end if;
 if exists(select 1 from seller_v3_review.accounts a where a.issuer=i.issuer and a.subject=i.subject and (a.relation_id<>p_relation or a.contact_id<>p_contact)) then raise exception 'intake_denied' using errcode='42501';end if;
 if i.status='verwerkt' and i.relation_id=p_relation and i.contact_id=p_contact and (p_object is null or p_object=i.object_id) then return i.object_id;end if;
 if i.status<>'ontvangen' then raise exception 'intake_conflict' using errcode='23505';end if;
 -- Serialize candidates for the same normalized postcode/address. No overwrite of an existing object.
 perform pg_advisory_xact_lock(hashtextextended(seller_v3_review.intake_address(i.gegevens->>'postcode')||':'||seller_v3_review.intake_address(i.gegevens->>'adres'),741852965));
 if p_object is not null then
  if not exists(select 1 from seller_v3_review.intake_matches(i.gegevens)m where m.id=p_object and not m.archief) then raise exception 'intake_conflict' using errcode='23505';end if;
  result:=p_object;
 else
  if exists(select 1 from seller_v3_review.intake_matches(i.gegevens)) then raise exception 'intake_conflict' using errcode='23505';end if;
  typed:=jsonb_populate_record(null::public.objecten,jsonb_build_object('type_vastgoed',i.gegevens->>'type','verhuurstatus',nullif(i.gegevens->>'verhuur','onbekend')));
  insert into public.objecten(objectnaam,adres,postcode,plaats,type_vastgoed,status,aanbiedingswijze,anoniem,intern_vertrouwelijk,aanbieder_relatie_id,vraagprijs,huurinkomsten,oppervlakte,verhuurstatus,bron,interne_opmerkingen,aangemaakt_door,is_portefeuille,transformatiepotentie)
  values(i.gegevens->>'titel',i.gegevens->>'adres',i.gegevens->>'postcode',i.gegevens->>'plaats',typed.type_vastgoed,'te_beoordelen','off_market',true,true,p_relation,(i.gegevens->>'vraagprijs')::bigint,(i.gegevens->>'jaarhuur')::bigint,(i.gegevens->>'oppervlakte')::numeric,typed.verhuurstatus,'Bito Connect objectaanmelding','Aangeleverde, nog niet geverifieerde informatie. Opgegeven rol: '||(i.gegevens->>'rol')||E'\n'||(i.gegevens->>'toelichting'),p_actor,(i.gegevens->>'portefeuille')::boolean,(i.gegevens->>'transformatie')::boolean) returning id into result;
 end if;
 update seller_v3_review.intakes set status='verwerkt',reviewed_at=clock_timestamp(),reviewed_by=p_actor,object_id=result,relation_id=p_relation,contact_id=p_contact where id=i.id;return result;
end $$;
create function seller_v3_review.reject_intake(p_actor uuid,p_intake uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not seller_v3_review.admin_ok(p_actor) then raise exception 'admin_required' using errcode='42501';end if;
 update seller_v3_review.intakes set status='afgewezen',reviewed_at=clock_timestamp(),reviewed_by=p_actor where id=p_intake and status='ontvangen';
 if not found then raise exception 'intake_conflict' using errcode='23505';end if;return true;
end $$;
revoke all on function seller_v3_review.intake_identity(text,uuid,text),seller_v3_review.intake_address(text),seller_v3_review.intake_matches(jsonb),seller_v3_review.intake_contacts(text),seller_v3_review.submit_intake(text,uuid,text,uuid,jsonb),seller_v3_review.own_intakes(text,uuid,text),seller_v3_review.admin_intakes(uuid),seller_v3_review.process_intake(uuid,uuid,uuid,text,uuid,uuid,uuid),seller_v3_review.reject_intake(uuid,uuid) from public;
grant execute on function seller_v3_review.submit_intake(text,uuid,text,uuid,jsonb),seller_v3_review.own_intakes(text,uuid,text) to seller_v3_ci_reader;
grant execute on function seller_v3_review.admin_intakes(uuid),seller_v3_review.process_intake(uuid,uuid,uuid,text,uuid,uuid,uuid),seller_v3_review.reject_intake(uuid,uuid) to seller_v3_ci_admin;

-- New relation + primary contact + object processing in one transaction, after
-- explicit internal review. Keep supplied name/company/phone as unverified values;
-- only the identity provider email is verified. No seller access granted.
create function seller_v3_review.process_intake_new_relation(p_actor uuid,p_intake uuid,p_subject uuid,p_email text,p_object uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare i seller_v3_review.intakes%rowtype; rel uuid; ct uuid; result uuid; person jsonb;
begin
 if not seller_v3_review.admin_ok(p_actor) then raise exception 'admin_required' using errcode='42501';end if;
 select * into i from seller_v3_review.intakes where id=p_intake for update;
 if not found or i.subject<>p_subject or i.email<>p_email or seller_v3_review.intake_identity(i.issuer,p_subject,p_email) is distinct from true then raise exception 'intake_denied' using errcode='42501';end if;
 if i.status='verwerkt' and i.relation_created and (p_object is null or p_object=i.object_id) then return i.object_id;end if;
 if i.status<>'ontvangen' then raise exception 'intake_conflict' using errcode='23505';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_email,741852966));
 -- Serialize candidate creation across different emails, so same-name/phone proposals cannot race.
 perform pg_advisory_xact_lock(741852967);
 if not seller_v3_review.can_create_intake_relation(p_email,i.gegevens) then raise exception 'intake_conflict' using errcode='23505';end if;
 person:=i.gegevens->'contactgegevens';
 insert into public.relaties(bedrijfsnaam,email,telefoon,contactpersoon,bron_relatie,aangemaakt_door)
 values(coalesce(nullif(trim(person->>'bedrijf'),''),trim(person->>'naam')),p_email,nullif(trim(person->>'telefoon'),''),trim(person->>'naam'),'Bito Connect objectaanmelding (contactgegevens opgegeven)',p_actor) returning id into rel;
 insert into public.relatie_contactpersonen(relatie_id,naam,email,telefoon,is_primair)
 values(rel,trim(person->>'naam'),p_email,nullif(trim(person->>'telefoon'),''),true) returning id into ct;
 result:=seller_v3_review.process_intake(p_actor,p_intake,p_subject,p_email,rel,ct,p_object);
 update seller_v3_review.intakes set relation_created=true where id=p_intake;
 return result;
end $$;
revoke all on function seller_v3_review.process_intake_new_relation(uuid,uuid,uuid,text,uuid) from public;
grant execute on function seller_v3_review.process_intake_new_relation(uuid,uuid,uuid,text,uuid) to seller_v3_ci_admin;
create function seller_v3_review.intake_summary(p_actor uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not seller_v3_review.admin_ok(p_actor) then raise exception 'admin_required' using errcode='42501';end if;
 return jsonb_build_object('teBeoordelen',(select count(*) from seller_v3_review.intakes where status='ontvangen'));
end $$;
revoke all on function seller_v3_review.intake_summary(uuid) from public;
grant execute on function seller_v3_review.intake_summary(uuid) to seller_v3_ci_admin;
