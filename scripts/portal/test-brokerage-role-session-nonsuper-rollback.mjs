import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const load=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const candidate=load('./review-brokerage-role-session-nonsuper-rollback.sql');
const core=load('./review-brokerage-role-session-nonsuper.sql');
const previous=load('./review-brokerage-role-session-production-rollback.sql');
test('exact non-superuser-tested body with only database identity guard adapted',()=>{
 const extract=s=>s.split('-- BEGIN COMPATIBLE SESSION CORE\n')[1].split('\n-- END COMPATIBLE SESSION CORE')[0];
 const restored=extract(candidate).replace("current_database()<>'postgres' OR current_user<>'postgres'","current_database()<>'portal_ci' OR current_user<>'bito_fixture_installer'").replace('Production rollback-only non-superuser session transport rehearsal required','Disposable role transport fixture required');
 assert.equal(restored,core.slice(core.indexOf('DO $guard$')));
 assert.match(extract(candidate),/WITH ADMIN FALSE, INHERIT FALSE, SET TRUE/);
 assert.match(extract(candidate),/REVOKE bito_role_session_read_exec,bito_role_session_write_exec FROM CURRENT_USER GRANTED BY CURRENT_USER/);
 assert.doesNotMatch(extract(candidate),/WITH ADMIN TRUE/);
});
test('retains existing production guard and ACL checks, adds matching installer attributes, and rolls back',()=>{
 const baseline=previous.split('-- BEGIN COMPATIBLE SESSION CORE\n')[0].slice(previous.indexOf('DO $exact$'));
 const preserved=baseline.replace("IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'\n OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname LIKE 'bito_role_session_%')","IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'\n OR current_setting('createrole_self_grant')<>''\n OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR NOT rolcreaterole OR NOT rolbypassrls))\n OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname LIKE 'bito_role_session_%')");
 assert.ok(candidate.includes(preserved));
 const post=previous.split('\n-- END COMPATIBLE SESSION CORE')[1].split("SELECT 'ROLE_SESSION_CLOSED_TRANSPORT_REHEARSAL_PASS'")[0];
 assert.ok(candidate.includes(post));
 assert.deepEqual(candidate.match(/^(?:BEGIN(?: [^;]+)?|ROLLBACK|COMMIT);$/gm),['BEGIN ISOLATION LEVEL REPEATABLE READ;','ROLLBACK;','BEGIN READ ONLY;','COMMIT;']);
 assert.equal((candidate.match(/current_setting\('createrole_self_grant'\)/g)||[]).length,2);
 assert.ok(candidate.endsWith("SELECT 'ROLE_SESSION_NONSUPER_ROLLBACK_VERIFIED' AS result;\nCOMMIT;\n"));
 assert.match(candidate,/NOT authorized for production execution/);
});
