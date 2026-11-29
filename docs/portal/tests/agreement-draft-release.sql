\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- Upgrade phase after legacy baseline tests. New drafts are explicitly defaulted;
-- old releases are not silently retrofitted or waived. Endpoint gating follows.
alter table bito_portal_private.publication_drafts alter column voorwaarden set default '{"nda":{"vereist":false,"tekst":""},"koperfee":{"vereist":true,"tekst":"","voor":["bezichtiging","bod"]}}'::jsonb;
alter table bito_portal_private.publication_drafts add constraint valid_draft_agreements check(voorwaarden is null or bito_portal_private.valid_agreement_draft(voorwaarden));
grant insert on bito_portal_private.agreement_policies to portal_ci_publication_executor;
create policy policy_release_insert on bito_portal_private.agreement_policies for insert to portal_ci_publication_executor with check(true);
-- Pin terms to the release, inside the same transaction. No later edit or
-- separate acceptance-policy publication can alter the released version.
create function bito_portal_private.pin_release_agreements()
returns trigger language plpgsql security definer set search_path='' as $$
declare v jsonb; n jsonb; f jsonb; nr boolean; fr boolean;
begin
 select voorwaarden into v from bito_portal_private.publication_drafts where publication_id=new.publication_id;
 if not bito_portal_private.valid_agreement_draft(v) then raise exception 'agreement_draft_required';end if;
 n:=v->'nda';f:=v->'koperfee';nr:=(n->>'vereist')::boolean;fr:=(f->>'vereist')::boolean;
 if (nr and length(trim(n->>'tekst'))=0) or (fr and length(trim(f->>'tekst'))=0) then raise exception 'agreement_terms_required';end if;
 insert into bito_portal_private.agreement_policies(publication_id,revision,nda_required,nda_text,fee_required,fee_text,fee_actions,configured_by)
 values(new.publication_id,new.revision,nr,case when nr then trim(n->>'tekst') end,fr,case when fr then trim(f->>'tekst') end,case when fr then array(select jsonb_array_elements_text(f->'voor')) else '{}'::text[] end,new.released_by);
 return new;
end $$;
grant create on schema bito_portal_private to portal_ci_publication_executor;
alter function bito_portal_private.pin_release_agreements() owner to portal_ci_publication_executor;
revoke create on schema bito_portal_private from portal_ci_publication_executor;
revoke all on function bito_portal_private.pin_release_agreements() from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_internal_publication;
create trigger pin_release_agreements after insert on bito_portal_private.publication_versions for each row execute function bito_portal_private.pin_release_agreements();
revoke execute on function bito_portal_private.configure_agreement_policy(uuid,uuid,integer,boolean,text,boolean,text,text[]) from portal_ci_agreement_writer;
commit;
