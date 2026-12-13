# Bito Connect — first pilot document review dossier, 13 December 2026

**Internal preparation only — not a legal opinion, approved snapshot, official release, evidence record, publication, or activation.** The owner reported all six live CRM practice checks passed. Live source 9489d7c2eea7e988cca5dd7637a2a9046b840560, deployment dpl_HMPNT3ELSZxre8GkHaBKsBLDKpgJ. Read-only inspection of CRM production: 16 drafts, operator revision 1 structurally valid, 0 official releases, 0 reviews, 0 role confirmations/evidence, 0 seller permissions/mandates, 0 publication records, 0 investor accounts, 0 platform activations, 0 receipt records; external enabled=false. No production writes.

## Exact five-document review scope

All source draft revisions 1. Hashes below are SHA-256 of exact UTF-8 body bytes, not signatures or evidence of acceptance.

| Key | Source SHA-256 | Status |
| --- | --- | --- |
| platform_nda_nl | f4801477d598e196c63b8c0e276088d24ffef1ffa53a61dc6d0684d46c389dca | 4 operator fields, read-only rendering complete |
| terms_of_use_nl | 514eb0efa4a70353a358428b2648a760109728eeeee736b3ee22b0d1ac7f233b | 2 operator fields, read-only rendering complete |
| privacy_notice_nl | ffcb67095b64ff8fe4f9c1bc02db16418f49375ee19ed0406f80b35e0222f43c | 11 placeholders; factual/legal completion needed |
| seller_mandate_nl | a6b3be414e91ca766a8c37b550bf6e98240b571ba8330df59fdb153c139eb50b | 12 typed fields; actual mandate required |
| buyer_fee_nl | e5706e6e167a593b3dd8f77cc9e564482384214664a4d1187b4f1524de0d1d02 | 7 typed fields; exact role and fee terms required |

Read-only composition from current operator profile, in existing ordered template mapping, produced:
- General NDA, 11,931 characters, no square-bracket placeholders; rendered SHA-256 87f951a88fc2d2b67370cd8e318d75f96c4ea0f4b2501edb1b9114e697905083.
- Terms of use, 3,591 characters, no square-bracket placeholders; rendered SHA-256 b3bbebbbba1fd85682c8c0dca343a900ae5b6c23fac8a1e9c4f7edfdc3db2e5e.

Both within existing 12,000-character limit. No rendered legal identity/address copied into repository. These are transient render checks, not persisted final drafts. Re-read source and profile revisions immediately before materializing review copies.

## Content acceptance and blockers

1. **General NDA:** preserve existing 15 articles, 3-year confidentiality per offer and 24-month anti-circumvention from recorded introduction, no automatic liquidated penalty, separate fees. Review the rendered exact version, not the unresolved template. Official activation currently copies the released snapshot body verbatim; never release/activate a raw placeholder body. A change to the stored general template's field mapping must be reconciled with existing preview/rendering before release.
2. **Terms of use:** same identity rendering rule. Explicit commercial agreements prevail where specifically agreed; confirm consistency with the applicable website/general terms. Public website cached copy of article 5(2) defaults to entitlement upon conclusion of the underlying agreement unless otherwise agreed. Pilot buyer-fee article 4 instead makes entitlement arise upon completion (direct sale: notarial transfer), with payment within 14 calendar days thereafter, per existing pilot design. Explicitly document this deviation, do not silently amend existing contracts. Verify current website version with owner/legal reviewer.
3. **Privacy notice:** verify actual third-party categories and source/notice obligations, per-purpose lawful basis (including interest balancing where appropriate), controller/contacts, processor contracts and subprocessors, actual processing/transfer regions and safeguards, retention criteria per category and actual deletion capability, required fields and consequences, and human versus automated admission decisions. Do not equate marketing consent with admission. No real retention periods or transfer facts established by this audit. Relevant AP guidance: https://autoriteitpersoonsgegevens.nl/themas/basis-avg/privacyrechten-avg/recht-op-informatie and https://autoriteitpersoonsgegevens.nl/nl/over-privacy/persoonsgegevens/bewaren-van-persoonsgegevens. Wwft determination and client/counterparty investigation remain separate.
4. **Seller mandate:** approve the typed source as a template, not as a signed mandate. Obtain actual verified seller authority and written permission for exact object, side, channels, allowed information, recipients, start, duration, exceptions and publication deadline. Default proposal 45 days, publication-only, not general sale exclusivity. Existing rights and conflicting obligations checked separately. No inferred consent.
5. **Buyer fee:** approve typed source only; exact transaction scope, actual buyer instruction, work, percentage, base, VAT, payment trigger and payer must be separately established. For direct property purchase the pilot supports payment within 14 days after notarized transfer. No fee for access, download or bid alone. No conflicting seller instruction/courtage; no liability imputed to non-consenting partners.

## Pilot scope proposal (not authorization)

Nieuw Bergen, Siebengewaldseweg 1 & 3: CRM shows available, €675,000 asking price, all three seller/owner/provider relationship links populated. This is a CRM observation, not verified offer terms or proof of authority. Confirm current package scope, price, actual legal seller, mandate, existing buyer introductions and conflicts. The proposed buyer-side pilot has one specifically selected investor, no public registration, and no outbound invitation until separate authorization. A role on a CRM relationship is not a legal role confirmation.

## Release boundary

Production `runtime_template_admin` explicitly allows only read/save; HTTP `legalConceptOnly=true` denies review/approval/release, and current TemplateEditor passes conceptOnly. Raw `runtime_document_release` has an existing v2 legal EXECUTE grant, so removing the UI/HTTP gate alone is not sufficient. The narrowly scoped existing admin flow must bind human review, snapshot approval and official release to an authenticated admin's live session, exact reviewed revision and document kind; keep external activation and receipt recording denied. Verify session and permissions before/after, reject obsolete revisions, raw sessionless approval/release and unresolved static document fields, retain typed fields for object templates only, preserve unrelated CRM routes. No capability changes in this record. No direct SQL insertion of artificial review references. Review/approval/release require actual authorized human action and substantive legal readiness. Do not open the pilot or register any acceptance based on this dossier.
