import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=n=>readFileSync(new URL(n,import.meta.url),'utf8');
test('closed prerequisite package contains exact reviewed source and no activation',()=>{
 const c=read('./review-brokerage-role-confirmation-gates.sql'), h=read('./review-typed-runtime-hooks.sql');
 const parts=[c.slice(c.indexOf('CREATE TABLE bito_portal_private.brokerage_role_confirmations(')).trim(),read('./review-render-released-template.sql').trim(),read('./review-typed-publication-binding.sql').trim(),h.slice(h.indexOf('CREATE FUNCTION bito_portal_private.review_typed_source_gate()'),h.indexOf('-- Patch only exact anchored statements')).trim()];
 const sql=read('./review-typed-prerequisites-production-rollback.sql');
 assert.equal(sql.split('-- BEGIN EXACT CLOSED PREREQUISITES\n')[1].split('-- END EXACT CLOSED PREREQUISITES')[0].trim(),parts.join('\n\n'));
 assert.match(sql,/^ROLLBACK;\s*$/m);
 assert.equal((sql.match(/^ROLLBACK;/gm)||[]).length,1);
 assert.doesNotMatch(sql,/\bCOMMIT\s*;|^\s*GRANT\s|CREATE OR REPLACE FUNCTION/im);
 assert.equal((sql.match(/CREATE FUNCTION bito_portal_private\./g)||[]).length,15);
 assert.equal((sql.match(/^CREATE TABLE bito_portal_private\./gm)||[]).length,2);
 assert.match(sql,/typed_existing_functions/);
 assert.match(sql,/typed_existing_tables/);
 assert.match(sql,/Closed prerequisite baseline mismatch/);
 assert.doesNotMatch(sql,/Nonunique publication lock anchor|fixture_typed_writer/);
});
