-- REVIEW CANDIDATE 07a: first fresh-schema guard rehearsal, after 01–06.
-- Only for disposable rollback tests. No operational grants or role creation.
-- Use invoker semantics in this fresh smoke test, not a superuser-owned
-- SECURITY DEFINER. Final runtime owner/ACL design and integration remain open.
-- Validation logic is retained from the existing fixture definitions.
create function bito_portal_private.check_terms_release_pin()
returns trigger language plpgsql set search_path='' as $terms_pin$
declare obj uuid;
begin
 select object_id into strict obj from bito_portal_private.publications where id=new.publication_id;
 if not exists(select 1 from bito_portal_private.terms_versions where id=new.platform_version and kind='platform_nda' and object_id is null)
 or (new.object_nda_version is not null and not exists(select 1 from bito_portal_private.terms_versions where id=new.object_nda_version and kind='object_nda' and object_id=obj))
 or (new.buyer_fee_version is not null and not exists(select 1 from bito_portal_private.terms_versions where id=new.buyer_fee_version and kind='buyer_fee' and object_id=obj))
 or cardinality(new.fee_actions)<>(select count(distinct x) from unnest(new.fee_actions) x)
 then raise exception 'invalid_terms_pin';end if;
 return new;
end $terms_pin$;
revoke all on function bito_portal_private.check_terms_release_pin() from public,anon,authenticated,service_role;
create trigger validate_terms_release_pin before insert on bito_portal_private.terms_release_pins for each row execute function bito_portal_private.check_terms_release_pin();

create function bito_portal_private.validate_evidence_revision()
returns trigger language plpgsql set search_path='' as $revision$
begin
 if new.evidence_revision>1 and not exists(select 1 from bito_portal_private.terms_evidence e join bito_portal_private.terms_versions v on v.id=e.version_id and v.kind='platform_nda' join bito_portal_private.terms_evidence_withdrawals w on w.evidence_id=e.id where e.id=new.replaces_evidence_id and e.version_id=new.version_id and e.terms_hash=new.terms_hash and e.account_id=new.account_id and e.relation_id=new.relation_id and e.contact_id=new.contact_id and e.evidence_revision=new.evidence_revision-1 and e.accepted_at<=new.accepted_at) then raise exception 'invalid_evidence_predecessor';end if;
 return new;
end $revision$;
revoke all on function bito_portal_private.validate_evidence_revision() from public,anon,authenticated,service_role;
create trigger validate_evidence_revision before insert on bito_portal_private.terms_evidence for each row execute function bito_portal_private.validate_evidence_revision();

create function bito_portal_private.require_onboarding_binding()
returns trigger language plpgsql set search_path='' as $guard$
begin
 if new.status='goedgekeurd' and (old.status is distinct from new.status or old.revision is distinct from new.revision or old.relatie_id is distinct from new.relatie_id or old.contactpersoon_id is distinct from new.contactpersoon_id) then
  if not exists(select 1 from bito_portal_private.onboarding_nda_bindings b
   join bito_portal_private.onboarding_nda_evidence o on o.id=b.registration_id
   join bito_portal_private.terms_evidence e on e.id=b.evidence_id
   where b.account_id=new.id and b.approved_revision=new.revision and b.relation_id=new.relatie_id and b.contact_id=new.contactpersoon_id and b.reviewed_by=new.approved_by
   and o.account_id=new.id and o.account_revision=old.revision and o.version_id=e.version_id and o.terms_hash=e.terms_hash and o.accepted_at=e.accepted_at
   and e.account_id=new.id and e.relation_id=new.relatie_id and e.contact_id=new.contactpersoon_id) then raise exception 'onboarding_binding_required';end if;
 end if;
 return new;
end $guard$;
revoke all on function bito_portal_private.require_onboarding_binding() from public,anon,authenticated,service_role;
create trigger require_onboarding_binding before update on bito_portal_private.accounts for each row execute function bito_portal_private.require_onboarding_binding();
