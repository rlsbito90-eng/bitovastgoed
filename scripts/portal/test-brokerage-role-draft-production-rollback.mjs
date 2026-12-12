import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const load=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const candidate=load('./review-brokerage-role-draft-production-rollback.sql');
const disposable=load('./review-brokerage-role-draft-schema.sql');
const inventory=load('./review-brokerage-writer-in-use-inventory.sql');
test('production rollback candidate embeds exact tested schema except database guard and label',()=>{
 const schema=candidate.split('-- BEGIN REVIEWED SCHEMA BODY\n')[1].split('\n-- END REVIEWED SCHEMA BODY')[0];
 const restored=schema.replace("current_database()<>'postgres' OR session_user<>'postgres'","current_database()<>'portal_ci'").replace('Unexpected production-compatible schema or original kind constraint','Unexpected disposable schema or original kind constraint');
 assert.equal(restored,disposable.slice(disposable.indexOf('DO $guard$')));
 assert.match(schema,/SECURITY INVOKER SET search_path=pg_catalog/g);
 assert.match(schema,/FORCE ROW LEVEL SECURITY/);
 assert.doesNotMatch(schema,/\bSECURITY DEFINER\b|\bGRANT\s|\bCREATE ROLE\b|\bALTER ROLE\b/i);
});
test('single write transaction always terminates in rollback; final commit read-only',()=>{
 assert.deepEqual(candidate.match(/^(?:BEGIN(?: [^;]+)?|ROLLBACK|COMMIT);$/gm),['BEGIN ISOLATION LEVEL REPEATABLE READ;','ROLLBACK;','BEGIN READ ONLY;','COMMIT;']);
 const before=candidate.split('\nROLLBACK;\n')[0],after=candidate.split('\nROLLBACK;\n')[1];
 assert.match(before,/BROKERAGE_ROLE_DRAFT_CLOSED_SCHEMA_PROBE_PASS/);
 assert.match(after,/BROKERAGE_ROLE_DRAFT_ROLLBACK_VERIFIED/);

 assert.match(after,/to_regclass\('bito_portal_private.brokerage_role_drafts'\) IS NOT NULL/);
 const baseline=inventory.slice(inventory.indexOf('DO $exact$'),inventory.indexOf("SELECT 'BROKERAGE_WRITER_IN_USE_VERIFIED'"));
 assert.ok(before.includes(baseline));
 assert.ok(after.includes(baseline));
 assert.doesNotMatch(after.replace(baseline,''),/^\s*(?:ALTER|CREATE|INSERT|UPDATE|DELETE|TRUNCATE|DROP|GRANT|REVOKE)\b/im);
});
test('new schema has no runtime access and old seven security fingerprints are guarded',()=>{
 assert.match(candidate,/DO \$closed\$/);
 assert.match(candidate,/has_any_column_privilege\(r.oid,'bito_portal_private.brokerage_role_drafts'/);
 assert.match(candidate,/AND NOT prosecdef/);
 assert.match(candidate,/p\.oid NOT IN \('bito_portal_private\.review_brokerage_role_draft_read\(uuid,uuid\)'::regprocedure,'bito_portal_private\.review_brokerage_role_draft_append\(uuid,uuid,integer,text,uuid,text\)'::regprocedure\)/);
 assert.match(candidate,/c\.oid NOT IN \('bito_portal_private\.brokerage_role_drafts'::regclass,'bito_portal_private\.brokerage_role_drafts_pkey'::regclass\)/);
 for(const tag of ['before','after','rolled_back']){
  const guard=candidate.split('DO $'+tag+'$')[1].split('END $'+tag+'$;')[0];
  const expected=JSON.parse(guard.match(/actual IS DISTINCT FROM '(\{[^']+\})'::jsonb/)[1]);
  assert.deepEqual(Object.keys(expected).sort(),['writer_invariant','other_portal_roles','memberships','policies','private_functions','private_relation_rights','private_schema_rights'].sort());
  assert.ok(Object.values(expected).every(x=>/^[0-9a-f]{32}$/.test(x)));
  if(tag==='before')continue;
  const first=candidate.split('DO $before$')[1].split('END $before$;')[0];
  assert.equal(JSON.stringify(expected),JSON.stringify(JSON.parse(first.match(/actual IS DISTINCT FROM '(\{[^']+\})'::jsonb/)[1])));
 }
});
