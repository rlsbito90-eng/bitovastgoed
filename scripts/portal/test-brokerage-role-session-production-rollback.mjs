import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const load=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const candidate=load('./review-brokerage-role-session-production-rollback.sql');
const compatible=load('./review-brokerage-role-session-compatible.sql');
const closed=load('./check-brokerage-role-draft-closed-install.sql');
const fixture=load('./test-brokerage-role-session-compatible.sql');
test('exact tested compatible session transport with only production database guard adjusted',()=>{
 const core=candidate.split('-- BEGIN COMPATIBLE SESSION CORE\n')[1].split('\n-- END COMPATIBLE SESSION CORE')[0];
 const restored=core.replace("current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'","current_database()<>'portal_ci' OR current_user<>'postgres'").replace('Production rollback-only session transport rehearsal required','Disposable role transport fixture required');
 assert.equal(restored,compatible.slice(compatible.indexOf('DO $guard$')));
 assert.equal((core.match(/runtime_internal_session_exists\(p_actor,p_session\)/g)||[]).length,3);
 assert.match(core,/REVOKE CREATE ON SCHEMA bito_portal_private/);
 assert.match(core,/WITH ADMIN TRUE, INHERIT FALSE, SET FALSE/);
 assert.doesNotMatch(core,/\bALTER ROLE\b|\bLOGIN PASSWORD\b|\bGRANT UPDATE\b|\bGRANT DELETE\b/i);
});
test('write transaction is rollback-only and exact previously verified closed installation check runs before and after',()=>{
 assert.deepEqual(candidate.match(/^(?:BEGIN(?: [^;]+)?|ROLLBACK|COMMIT);$/gm),['BEGIN ISOLATION LEVEL REPEATABLE READ;','ROLLBACK;','BEGIN READ ONLY;','COMMIT;']);
 const baseline=closed.slice(closed.indexOf('DO $exact$'),closed.indexOf("SELECT 'BROKERAGE_ROLE_DRAFT_CLOSED_INSTALL_VERIFIED'"));
 const [before,after]=candidate.split('\nROLLBACK;\n');
 assert.ok(before.includes(baseline));
 assert.ok(after.includes(baseline));
 assert.match(after,/ROLE_SESSION_CLOSED_TRANSPORT_ROLLBACK_VERIFIED/);
 assert.doesNotMatch(after.replace(baseline,''),/^\s*(?:ALTER|CREATE|INSERT|UPDATE|DELETE|TRUNCATE|DROP|GRANT|REVOKE)\b/im);
});
test('exact fixture privilege checks plus production session predicate guard and closed transport limits',()=>{
 const acl=fixture.slice(fixture.indexOf('DO $acl$'),fixture.indexOf('SET LOCAL ROLE bito_role_session_read'));
 assert.ok(candidate.includes(acl));
 assert.equal((candidate.match(/DO \$session_pre\$/g)||[]).length,2);
 assert.equal((candidate.match(/5187814f83335530073193345ba3454f/g)||[]).length,3);
 assert.match(candidate,/DO \$session_after\$/);
 assert.match(candidate,/has_any_column_privilege\(r.oid,c.oid/);
 assert.match(candidate,/NOT authorized for production execution/);
});
