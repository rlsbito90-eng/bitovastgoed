import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=n=>readFileSync(new URL(n,import.meta.url),'utf8');
const s=read('./review-typed-runtime-structural-production-rollback.sql');
test('structural package is rollback-only with no production privileges or persistent data writes',()=>{
 assert.match(s,/STRUCTURAL ROLLBACK ONLY/);
 assert.equal((s.match(/^BEGIN;$/gm)||[]).length,1);
 assert.equal((s.match(/^ROLLBACK;$/gm)||[]).length,1);
 assert.match(s,/ROLLBACK;\s*$/);
 assert.doesNotMatch(s,/^\s*(COMMIT;|GRANT\s|CREATE ROLE|ALTER ROLE|CREATE POLICY|ALTER POLICY|DROP POLICY|ALTER TABLE auth\.|ALTER TABLE storage\.)/mi);
 assert.doesNotMatch(s,/typed_render_review|fixture_role_refs|fixture_source|typed_review_publication_executor/);
 assert.match(s,/current_database\(\)<>'postgres'/);
 assert.match(s,/\)<>160/);
 assert.match(s,/\)<>58/);
 assert.match(s,/\)<>167/);
 assert.match(s,/count\(\*\)\+56 FROM runtime_existing_trg/);
});
test('retains reviewed patch sections byte-for-byte, except independent guard and volatility manifest',()=>{
 const sections=[{"key":"hooks","path":"./review-typed-runtime-hooks.sql"},{"key":"config_receipts","path":"./review-typed-runtime-config-receipts.sql"},{"key":"config_session","path":"./review-typed-runtime-session-config.sql"},{"key":"role_read","path":"./review-typed-read-role.sql"},{"key":"status_read","path":"./review-typed-runtime-read-status.sql"},{"key":"wrappers","path":"./review-typed-runtime-wrappers.sql"},{"key":"publication_session","path":"./test-review-typed-runtime-restricted-publication.sql"},{"key":"source_triggers","path":"./review-typed-runtime-source-coverage.sql"}];
 const bounds=[["DO $patch$","REVOKE ALL ON FUNCTION bito_portal_private.pin_reviewed_object_config"],["CREATE FUNCTION bito_portal_private.review_typed_receipt_context","REVOKE ALL ON FUNCTION bito_portal_private.runtime_object_config"],["CREATE FUNCTION bito_portal_private.review_typed_config_context","REVOKE ALL ON FUNCTION bito_portal_private.review_typed_config_context"],["CREATE FUNCTION bito_portal_private.review_typed_read_role","REVOKE ALL ON FUNCTION"],["CREATE FUNCTION bito_portal_private.review_typed_read_status","REVOKE ALL ON FUNCTION bito_portal_private.versioned_agreement_status"],["CREATE OR REPLACE FUNCTION bito_portal_private.runtime_internal_publication","-- END WRAPPER SOURCE"],["CREATE FUNCTION bito_portal_private.review_typed_publication_session","CREATE ROLE typed_review_publication_executor"],["DO $private$",null]];
 sections.forEach(({key,path},i)=>{
  const src=read(path),[a,b]=bounds[i],start=src.indexOf(a),end=b?src.indexOf(b,start+a.length):src.length;
  assert.ok(start>=0&&end>start,key+' source boundaries missing');const fragment=src.slice(start,end).trim();
  assert.ok(s.includes(fragment),key+' source drift');
 });
});
