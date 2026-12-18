# Bito AI — agent retrieval and synthesis candidate

V3 is backward compatible with existing V2 and manual requests. The V3 web client sends the V3 protocol and discloses that selected CRM evidence is transmitted for synthesis. Deploy backend before web. Do not promote until integrated two-call accounting and authenticated production acceptance have been completed.

- Catalogue: 92 explicitly permitted business tables, derived from authenticated SELECT grants and RLS metadata. System secrets, auth, raw payloads, contact credentials, attachment content and other operational data are not included. No service-role data reading; the service role remains isolated to the existing budget ledger.
- Scope: admin session verified before each model call. Server validated select fields, named filters, known joins, exact counts, bounded numeric aggregates; incomplete data signalled. No arbitrary SQL or database mutations. Each paid call reserves separately before execution, and combines settled usage in the result. Uncertain provider outcomes retain reservations; no retry.
- Current limitations: no persistent history, document ingestion, separate external portal database integration, edits, voice or native iOS. Business fields are a static schema snapshot and must evolve with migrations. RLS metadata is not a guarantee of query coverage or successful runtime authorization. Up to four query selections, no iterative planning; list limit 30, numeric aggregate limit 1000. Related records are not yet comprehensively enriched. 
- Tests: local Node suite, 56 passed (7 new). Full authenticated live acceptance and end-to-end two-stage provider/budget testing pending. 

## Answer presentation

Safe text-only Markdown subset (headings, emphasis, lists, tables, quotes and code); no raw HTML or active external content. Mobile tables stack into labelled rows. Legacy V2 key/value lines render as cards. Chat uses page scrolling, compact composer and explicitly retains Enter with Shift+Enter. V3 fallback is human-readable; second call reserve denial returns the first settled charge, uncertainty returns the normal error contract. 60 local server tests passed including four new two-stage accounting tests. Frontend and integrated release acceptance pending.
