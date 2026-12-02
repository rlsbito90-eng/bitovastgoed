-- REVIEW CANDIDATE 06f — retire legacy agreement write/read entry points.
-- Preserve signatures during reconciliation; never translate old acceptances
-- into current terms evidence. Fail closed even if an old caller remains.
-- No data deletion, no schema drop, no grants and no production execution.
create or replace function bito_portal_private.configure_agreement_policy(p_actor uuid,p_id uuid,p_revision integer,p_nda boolean,p_nda_text text,p_fee boolean,p_fee_text text,p_actions text[])
returns boolean language plpgsql security definer set search_path='' as $retired$
begin raise exception 'legacy_agreement_retired' using errcode='42501';end $retired$;
create or replace function bito_portal_private.agreement_terms(p_issuer text,p_subject text,p_id uuid,p_revision integer,p_kind text)
returns table(tekst text,hash text) language plpgsql stable security definer set search_path='' as $retired$
begin raise exception 'legacy_agreement_retired' using errcode='42501';end $retired$;
create or replace function bito_portal_private.accept_agreement(p_issuer text,p_subject text,p_id uuid,p_revision integer,p_kind text,p_hash text,p_authority boolean)
returns uuid language plpgsql security definer set search_path='' as $retired$
begin raise exception 'legacy_agreement_retired' using errcode='42501';end $retired$;
