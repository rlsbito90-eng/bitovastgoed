-- Disposable only. Conversation tied to the exact active CRM-linked dossier release.
do $$ begin if current_database()<>'portal_ci' or to_regnamespace('seller_v3_fixture') is null then raise exception 'Disposable seller rehearsal required';end if;end $$;
create table seller_v3_review.messages(
 id uuid primary key default gen_random_uuid(),release_id uuid not null references seller_v3_review.releases(id),
 direction text not null check(direction in ('verkoper','bito')),actor uuid not null,request_id uuid not null,
 body text not null check(length(trim(body)) between 1 and 2000),sent_at timestamptz not null default clock_timestamp(),
 unique(release_id,direction,request_id)
);
alter table seller_v3_review.messages enable row level security;
revoke all on seller_v3_review.messages from public;
create function seller_v3_review.conversation_scope(p_account uuid,p_release uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from seller_v3_review.accounts a join seller_v3_review.releases r on r.account_id=a.id and r.id=p_release
 where a.id=p_account and a.status='approved' and r.account_revision=a.revision and r.revoked_at is null
 and seller_v3_review.contact_ok(a.relation_id,a.contact_id,a.verified_email) and seller_v3_review.object_ok(r.object_id,a.relation_id))
$$;
create function seller_v3_review.seller_account(p_issuer text,p_subject uuid,p_email text) returns uuid language sql stable set search_path='' as $$
 select id from seller_v3_review.accounts where issuer=p_issuer and subject=p_subject and verified_email=p_email and status='approved'
$$;
create function seller_v3_review.conversation_rows(p_release uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object('id',id,'richting',direction,'tekst',body,'datum',to_char(sent_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) order by sent_at,id),'[]'::jsonb)) from seller_v3_review.messages where release_id=p_release
$$;
create function seller_v3_review.write_message(p_actor uuid,p_account uuid,p_release uuid,p_request uuid,p_body text,p_direction text) returns uuid language plpgsql set search_path='' as $$
 declare found_message seller_v3_review.messages%rowtype; result uuid;
 begin
 perform 1 from seller_v3_review.accounts where id=p_account for update;
 perform 1 from seller_v3_review.releases where id=p_release and account_id=p_account for update;
 if not seller_v3_review.conversation_scope(p_account,p_release) or p_actor is null or p_request is null or p_body is null or length(trim(p_body)) not between 1 and 2000 or p_direction not in ('verkoper','bito') then raise exception 'conversation_denied' using errcode='42501';end if;
 select * into found_message from seller_v3_review.messages where release_id=p_release and direction=p_direction and request_id=p_request;
 if found then
 if found_message.actor<>p_actor or found_message.body<>trim(p_body) then raise exception 'message_conflict' using errcode='23505';end if;
 return found_message.id;end if;
 if (select count(*) from seller_v3_review.messages where release_id=p_release)>=100 then raise exception 'conversation_limit';end if;
 insert into seller_v3_review.messages(release_id,direction,actor,request_id,body) values(p_release,p_direction,p_actor,p_request,trim(p_body)) returning id into result;
 return result;
 end $$;
create function seller_v3_review.seller_conversation(p_issuer text,p_subject uuid,p_email text,p_release uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
 declare a uuid:=seller_v3_review.seller_account(p_issuer,p_subject,p_email);begin
 if not seller_v3_review.conversation_scope(a,p_release) then raise exception 'conversation_denied' using errcode='42501';end if;
 return seller_v3_review.conversation_rows(p_release);end $$;
create function seller_v3_review.seller_message(p_issuer text,p_subject uuid,p_email text,p_release uuid,p_request uuid,p_body text) returns uuid language plpgsql security definer set search_path='' as $$
 declare a uuid;begin
 select id into a from seller_v3_review.accounts where issuer=p_issuer and subject=p_subject and verified_email=p_email and status='approved' for update;
 return seller_v3_review.write_message(p_subject,a,p_release,p_request,p_body,'verkoper');end $$;
create function seller_v3_review.admin_conversation(p_actor uuid,p_account uuid,p_release uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
 begin if not seller_v3_review.admin_ok(p_actor) or not seller_v3_review.conversation_scope(p_account,p_release) then raise exception 'conversation_denied' using errcode='42501';end if;return seller_v3_review.conversation_rows(p_release);end $$;
create function seller_v3_review.admin_reply(p_actor uuid,p_account uuid,p_release uuid,p_request uuid,p_body text) returns uuid language plpgsql security definer set search_path='' as $$
 begin if not seller_v3_review.admin_ok(p_actor) then raise exception 'conversation_denied' using errcode='42501';end if;return seller_v3_review.write_message(p_actor,p_account,p_release,p_request,p_body,'bito');end $$;
revoke all on function seller_v3_review.conversation_scope(uuid,uuid),seller_v3_review.seller_account(text,uuid,text),seller_v3_review.conversation_rows(uuid),seller_v3_review.write_message(uuid,uuid,uuid,uuid,text,text),seller_v3_review.seller_conversation(text,uuid,text,uuid),seller_v3_review.seller_message(text,uuid,text,uuid,uuid,text),seller_v3_review.admin_conversation(uuid,uuid,uuid),seller_v3_review.admin_reply(uuid,uuid,uuid,uuid,text) from public;
grant execute on function seller_v3_review.seller_conversation(text,uuid,text,uuid),seller_v3_review.seller_message(text,uuid,text,uuid,uuid,text) to seller_v3_ci_reader;
grant execute on function seller_v3_review.admin_conversation(uuid,uuid,uuid),seller_v3_review.admin_reply(uuid,uuid,uuid,uuid,text) to seller_v3_ci_admin;
