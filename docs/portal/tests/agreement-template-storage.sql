\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Internal-only templates. Approval is not publication or activation.
create table bito_portal_private.agreement_template_drafts(
 template_key text primary key check(template_key~'^[a-z][a-z0-9_]{0,79}$'),
 kind text not null check(kind in ('platform_nda','object_nda_clause','buyer_fee','seller_mandate','terms_of_use','privacy_notice','intermediary_agreement')),
 language text not null check(language in ('nl','en')),
 title text not null check(length(trim(title)) between 1 and 200),
 body text not null check(length(body)<=12000),
 revision integer not null default 1 check(revision>0),
 edited_by uuid not null references auth.users(id),
 edited_at timestamptz not null default now()
);
create table bito_portal_private.agreement_template_reviews(
 id uuid primary key default gen_random_uuid(),
 template_key text not null references bito_portal_private.agreement_template_drafts(template_key),
 revision integer not null check(revision>0),
 kind text not null,
 language text not null,
 title text not null,
 body text not null,
 reviewer text not null check(length(trim(reviewer)) between 1 and 200),
 review_reference text not null check(length(trim(review_reference)) between 1 and 500),
 recorded_by uuid not null references auth.users(id),
 recorded_at timestamptz not null default now(),
 unique(template_key,revision)
);
create table bito_portal_private.agreement_template_versions(
 id uuid primary key default gen_random_uuid(),
 template_key text not null references bito_portal_private.agreement_template_drafts(template_key),
 version_no integer not null check(version_no>0),
 review_id uuid not null unique references bito_portal_private.agreement_template_reviews(id),
 draft_revision integer not null check(draft_revision>0),
 kind text not null,
 language text not null,
 title text not null,
 body text not null check(length(trim(body)) between 1 and 12000),
 body_hash text not null check(body_hash=encode(sha256(convert_to(body,'UTF8')),'hex')),
 approved_by uuid not null references auth.users(id),
 approved_at timestamptz not null default now(),
 unique(template_key,version_no),unique(template_key,draft_revision)
);
create role portal_ci_template_executor nologin noinherit nobypassrls;
create role portal_ci_template_writer nologin noinherit nobypassrls;
grant usage on schema bito_portal_private,public to portal_ci_template_executor;
grant usage on schema bito_portal_private to portal_ci_template_writer;
grant select(user_id,role) on public.user_roles to portal_ci_template_executor;
alter table bito_portal_private.agreement_template_drafts enable row level security;
alter table bito_portal_private.agreement_template_reviews enable row level security;
alter table bito_portal_private.agreement_template_versions enable row level security;
revoke all on bito_portal_private.agreement_template_drafts,bito_portal_private.agreement_template_reviews,bito_portal_private.agreement_template_versions from public,anon,authenticated,service_role,portal_ci_template_writer,portal_ci_terms_worker,portal_ci_agreement_user,portal_ci_offer_reader;
grant select,insert,update on bito_portal_private.agreement_template_drafts to portal_ci_template_executor;
grant select,insert on bito_portal_private.agreement_template_reviews,bito_portal_private.agreement_template_versions to portal_ci_template_executor;
create policy template_drafts_executor on bito_portal_private.agreement_template_drafts for all to portal_ci_template_executor using(true) with check(true);
create policy template_reviews_read on bito_portal_private.agreement_template_reviews for select to portal_ci_template_executor using(true);
create policy template_reviews_insert on bito_portal_private.agreement_template_reviews for insert to portal_ci_template_executor with check(true);
create policy template_versions_read on bito_portal_private.agreement_template_versions for select to portal_ci_template_executor using(true);
create policy template_versions_insert on bito_portal_private.agreement_template_versions for insert to portal_ci_template_executor with check(true);

create function bito_portal_private.runtime_template_admin(p_actor uuid,p_cmd jsonb)
returns jsonb language plpgsql security definer set search_path='' as $template_admin$
declare act text:=p_cmd->>'actie'; k text:=p_cmd->>'key'; expected integer;
 d bito_portal_private.agreement_template_drafts%rowtype;
 r bito_portal_private.agreement_template_reviews%rowtype;
 v bito_portal_private.agreement_template_versions%rowtype;
 latest integer; review_exists boolean;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>65536 or k is null or k!~'^[a-z][a-z0-9_]{0,79}$' or act is null then raise exception 'invalid_template_command';end if;
 if act='lezen' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>2 then raise exception 'invalid_template_command';end if;
 elsif act='opslaan' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>7 or not(p_cmd ?& array['actie','key','expectedRevision','kind','language','title','text']) or jsonb_typeof(p_cmd->'text') is distinct from 'string' then raise exception 'invalid_template_command';end if;
 elsif act='beoordeling_registreren' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>5 or not(p_cmd ?& array['actie','key','expectedRevision','reviewer','reviewReference']) then raise exception 'invalid_template_command';end if;
 elsif act='goedkeuren' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>3 or not(p_cmd ?& array['actie','key','expectedRevision']) then raise exception 'invalid_template_command';end if;
 else raise exception 'invalid_template_command';end if;
 perform pg_advisory_xact_lock(hashtextextended(k,739145));
 select * into d from bito_portal_private.agreement_template_drafts where template_key=k;
 if act<>'lezen' then
  expected:=(p_cmd->>'expectedRevision')::integer;
  if expected is distinct from coalesce(d.revision,0) then raise exception 'template_revision_conflict';end if;
  if act='opslaan' then
   if d.template_key is null then
    insert into bito_portal_private.agreement_template_drafts(template_key,kind,language,title,body,edited_by)
    values(k,p_cmd->>'kind',p_cmd->>'language',trim(p_cmd->>'title'),p_cmd->>'text',p_actor) returning * into d;
   else
    if d.kind is distinct from p_cmd->>'kind' or d.language is distinct from p_cmd->>'language' then raise exception 'template_scope_conflict';end if;
    if d.title is distinct from trim(p_cmd->>'title') or d.body is distinct from p_cmd->>'text' then
     update bito_portal_private.agreement_template_drafts set title=trim(p_cmd->>'title'),body=p_cmd->>'text',revision=revision+1,edited_by=p_actor,edited_at=now() where template_key=k returning * into d;
    end if;
   end if;
  elsif d.template_key is null or length(trim(d.body))=0 then raise exception 'template_text_required';
  elsif act='beoordeling_registreren' then
   -- Evidence is a recorded human review reference, NOT automatic legal validation.
   insert into bito_portal_private.agreement_template_reviews(template_key,revision,kind,language,title,body,reviewer,review_reference,recorded_by)
   values(k,d.revision,d.kind,d.language,d.title,d.body,trim(p_cmd->>'reviewer'),trim(p_cmd->>'reviewReference'),p_actor)
   on conflict(template_key,revision) do nothing returning * into r;
   if r.id is null then
    select * into strict r from bito_portal_private.agreement_template_reviews where template_key=k and revision=d.revision;
    if r.reviewer is distinct from trim(p_cmd->>'reviewer') or r.review_reference is distinct from trim(p_cmd->>'reviewReference') then raise exception 'template_review_conflict';end if;
   end if;
  elsif act='goedkeuren' then
   select * into r from bito_portal_private.agreement_template_reviews where template_key=k and revision=d.revision;
   if not found or r.title is distinct from d.title or r.body is distinct from d.body or r.kind is distinct from d.kind or r.language is distinct from d.language then raise exception 'template_review_required';end if;
   select * into v from bito_portal_private.agreement_template_versions where template_key=k and draft_revision=d.revision;
   if not found then
    select coalesce(max(version_no),0) into latest from bito_portal_private.agreement_template_versions where template_key=k;
    insert into bito_portal_private.agreement_template_versions(template_key,version_no,review_id,draft_revision,kind,language,title,body,body_hash,approved_by)
    values(k,latest+1,r.id,d.revision,d.kind,d.language,d.title,d.body,encode(sha256(convert_to(d.body,'UTF8')),'hex'),p_actor) returning * into v;
   end if;
  end if;
 end if;
 if d.template_key is null then return jsonb_build_object('key',k,'concept',null,'beoordeeld',false,'laatsteVersie',null);end if;
 select exists(select 1 from bito_portal_private.agreement_template_reviews where template_key=k and revision=d.revision) into review_exists;
 select * into v from bito_portal_private.agreement_template_versions where template_key=k order by version_no desc limit 1;
 return jsonb_build_object('key',k,'concept',jsonb_build_object('key',k,'kind',d.kind,'language',d.language,'title',d.title,'text',d.body,'revision',d.revision),'beoordeeld',review_exists,'laatsteVersie',case when v.id is null then null else jsonb_build_object('id',v.id,'versie',v.version_no,'conceptRevisie',v.draft_revision,'hash',v.body_hash,'goedgekeurdOp',v.approved_at) end);
end $template_admin$;
grant create on schema bito_portal_private to portal_ci_template_executor;
alter function bito_portal_private.runtime_template_admin(uuid,jsonb) owner to portal_ci_template_executor;
revoke create on schema bito_portal_private from portal_ci_template_executor;
revoke all on function bito_portal_private.runtime_template_admin(uuid,jsonb) from public,anon,authenticated,service_role,portal_ci_terms_worker,portal_ci_agreement_user,portal_ci_offer_reader;
grant execute on function bito_portal_private.runtime_template_admin(uuid,jsonb) to portal_ci_template_writer;
commit;
