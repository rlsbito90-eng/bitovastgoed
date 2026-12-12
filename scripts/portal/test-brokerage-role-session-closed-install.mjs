import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const load=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const rehearsal=load('./review-brokerage-role-session-nonsuper-rollback.sql');
const install=load('./install-brokerage-role-session-closed.sql');
const check=load('./check-brokerage-role-session-closed-install.sql');
const projection=load('./check-brokerage-role-session-existing-security.sql');
const body=s=>s.slice(s.indexOf('BEGIN ISOLATION LEVEL REPEATABLE READ;')).split("\nSELECT 'ROLE_SESSION_NONSUPER_")[0];
function block(s,tag){
 const start=s.indexOf('DO $'+tag+'$'),end=s.indexOf('END $'+tag+'$;',start);
 assert.ok(start>=0&&end>start,'missing guard '+tag);
 return s.slice(start,end+('END $'+tag+'$;').length);
}
test('permanent candidate write transaction is identical to successful production rehearsal',()=>{
 assert.equal(body(install),body(rehearsal));
 assert.deepEqual(install.match(/^(?:BEGIN(?: [^;]+)?|ROLLBACK|COMMIT);$/gm),['BEGIN ISOLATION LEVEL REPEATABLE READ;','COMMIT;']);
 assert.ok(install.endsWith("SELECT 'ROLE_SESSION_NONSUPER_CLOSED_INSTALL_PASS' AS result;\nCOMMIT;\n"));
 assert.match(install,/NOT authorized for execution/);
});
test('independent postcheck preserves exact security guards and function sources',()=>{
 for(const tag of ['exact','roles','installed','sourcecheck','closed_transport','acl','session_after'])assert.ok(check.includes(block(rehearsal,tag)),tag);
 const core=body(rehearsal).split('-- BEGIN COMPATIBLE SESSION CORE\n')[1].split('\n-- END COMPATIBLE SESSION CORE')[0];
 const funcs=[...core.matchAll(/CREATE FUNCTION bito_portal_private\.(role_transport_session_(?:read|append))\([^]*? AS \$fn\$([^]*?)\$fn\$;/g)];
 assert.equal(funcs.length,2);
 for(const [,name,source] of funcs)assert.ok(check.includes("'bito_portal_private."+name+"("+ (name.endsWith('_read')?'uuid,uuid,uuid':'uuid,uuid,uuid,integer,text,uuid,text') +")'::regprocedure) IS DISTINCT FROM $rolebody$"+source+"$rolebody$"));
 assert.deepEqual(check.match(/^(?:BEGIN(?: [^;]+)?|ROLLBACK|COMMIT);$/gm),['BEGIN READ ONLY;','COMMIT;']);
 assert.match(check,/DO \$installed_closed\$/);
 assert.ok(check.endsWith("SELECT 'ROLE_SESSION_NONSUPER_CLOSED_INSTALL_VERIFIED' AS result;\nCOMMIT;\n"));
 assert.deepEqual(projection.match(/^(?:BEGIN(?: [^;]+)?|ROLLBACK|COMMIT);$/gm),['BEGIN READ ONLY;','COMMIT;']);
 assert.doesNotMatch(projection,/^\s*(?:ALTER|CREATE|INSERT|UPDATE|DELETE|TRUNCATE|DROP|GRANT|REVOKE)\b/im);
 for(const key of ['roles','memberships','policies','functions','relation_rights','column_rights','schema_rights','constraints','default_rights'])assert.match(projection,new RegExp(' AS '+key+'[,;]'));
});
