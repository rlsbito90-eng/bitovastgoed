import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const load=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const rehearsal=load('./review-brokerage-role-draft-production-rollback.sql');
const install=load('./install-brokerage-role-draft-closed.sql');
const check=load('./check-brokerage-role-draft-closed-install.sql');
const body=sql=>sql.slice(sql.indexOf('BEGIN ISOLATION LEVEL REPEATABLE READ;')).split("\nSELECT 'BROKERAGE_ROLE_DRAFT_")[0];
test('permanent candidate preserves entire successfully rehearsed write transaction',()=>{
 assert.equal(body(install),body(rehearsal));
 assert.deepEqual(install.match(/^(?:BEGIN(?: [^;]+)?|ROLLBACK|COMMIT);$/gm),['BEGIN ISOLATION LEVEL REPEATABLE READ;','COMMIT;']);
 assert.ok(install.endsWith("SELECT 'BROKERAGE_ROLE_DRAFT_CLOSED_SCHEMA_INSTALL_PASS' AS result;\nCOMMIT;\n"));
 assert.match(install,/NOT authorized for execution/);
});
test('separate read-only verification repeats existing and new security guards',()=>{
 const original=body(rehearsal);
 const baseline=original.slice(original.indexOf('DO $exact$'),original.indexOf('DO $inventory$'));
 const post=original.slice(original.indexOf('DO $closed$'));
 assert.ok(check.includes(baseline));
 assert.ok(check.includes(post));
 assert.deepEqual(check.match(/^(?:BEGIN(?: [^;]+)?|ROLLBACK|COMMIT);$/gm),['BEGIN READ ONLY;','COMMIT;']);
 assert.match(check,/DO \$installed\$/);
 assert.match(check,/''seller_engagement''::text, ''seller_fee''::text/);
 assert.match(check,/DO \$sourcecheck\$/);
 const src=load('./review-brokerage-role-draft-schema.sql');
 const functions=[...src.matchAll(/CREATE FUNCTION bito_portal_private\.(review_brokerage_role_draft_(?:read|append))\([^]*? AS \$fn\$([^]*?)\$fn\$;/g)];
 assert.equal(functions.length,2);
 for(const [,name,source] of functions){
  assert.ok(check.includes("'bito_portal_private."+name+"("+ (name.endsWith('_read')?'uuid,uuid':'uuid,uuid,integer,text,uuid,text') +")'::regprocedure) IS DISTINCT FROM $rolebody$"+source+"$rolebody$"));
 }
 assert.doesNotMatch(check.replace(baseline,'').replace(/\$rolebody\$[^]*?\$rolebody\$/g,''),/^\s*(?:ALTER|CREATE|INSERT|UPDATE|DELETE|TRUNCATE|DROP|GRANT|REVOKE)\b/im);
 assert.ok(check.endsWith("SELECT 'BROKERAGE_ROLE_DRAFT_CLOSED_INSTALL_VERIFIED' AS result;\nCOMMIT;\n"));
});
