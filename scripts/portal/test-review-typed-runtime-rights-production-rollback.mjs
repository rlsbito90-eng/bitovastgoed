import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=n=>readFileSync(new URL(n,import.meta.url),'utf8');
const s=read('./review-typed-runtime-rights-production-rollback.sql'),base=read('./review-typed-runtime-structural-production-rollback.sql');
test('extends exact successful structural rollback before any rights changes',()=>{
 const prefix=base.replace(/^-- STRUCTURAL ROLLBACK ONLY\. NOT AN ACTIVATION OR PERMANENT INSTALLER\./,'-- COMBINED RIGHTS ROLLBACK ONLY. NOT AN ACTIVATION OR PERMANENT INSTALLER.').replace(/SELECT 'runtime structural DDL rehearsal; 14 changed definitions; 7 closed new functions; 56 temporary triggers; no runtime rights' AS result;\nROLLBACK;\s*$/,'');
 assert.ok(s.startsWith(prefix));
 assert.equal((s.match(/^BEGIN;$/gm)||[]).length,1);assert.equal((s.match(/^ROLLBACK;$/gm)||[]).length,1);
 assert.match(s,/ROLLBACK;\s*$/);assert.doesNotMatch(s,/^\s*COMMIT;/m);
 assert.equal((s.match(/^CREATE ROLE /gm)||[]).length,1);assert.match(s,/CREATE ROLE bito_connect_exec_typed_validator NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS/);
 assert.doesNotMatch(s,/^\s*(GRANT (?:INSERT|UPDATE|DELETE|TRUNCATE)|ALTER ROLE|ALTER TABLE auth\.|ALTER TABLE storage\.)/mi);
 assert.match(s,/REVOKE EXECUTE ON FUNCTION bito_portal_private\.runtime_object_config/);
 assert.match(s,/typed_publication_session_required/);
 assert.match(s,/REVOKE CREATE ON SCHEMA bito_portal_private FROM/);
 assert.equal((s.match(/^CREATE POLICY typed_validator_read /gm)||[]).length,30);
 assert.equal((s.match(/^CREATE POLICY typed_runtime_admin_read /gm)||[]).length,1);
});
