import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const load=n=>readFileSync(new URL(n,import.meta.url),'utf8');
const rehearsal=load('./review-brokerage-role-evidence-production-rollback.sql');
const install=load('./install-brokerage-role-evidence-closed.sql');
const check=load('./check-brokerage-role-evidence-closed-install.sql');
const projection=load('./check-brokerage-role-evidence-existing-security.sql');
const fixture=load('./test-brokerage-role-evidence-schema.sql');
const body=s=>s.slice(s.indexOf('BEGIN ISOLATION LEVEL REPEATABLE READ;')).split("\nSELECT 'ROLE_EVIDENCE_CLOSED_")[0];
assert.equal(body(install),body(rehearsal));
assert.deepEqual(install.match(/^(?:BEGIN(?: [^;]+)?|ROLLBACK|COMMIT);$/gm),['BEGIN ISOLATION LEVEL REPEATABLE READ;','COMMIT;']);
assert.ok(install.endsWith("SELECT 'ROLE_EVIDENCE_CLOSED_INSTALL_PASS' AS result;\nCOMMIT;\n"));
assert.match(install,/NOT authorized for execution/);
function block(s,tag){
 const a=s.indexOf('DO $'+tag+'$'),b=s.indexOf('END $'+tag+'$;',a);
 assert.ok(a>=0&&b>a,tag);
 return s.slice(a,b+('END $'+tag+'$;').length);
}
for(const tag of ['exact','roles','installed','sourcecheck','closed_transport','acl','session_after','transport_sources','installed_closed','evidence_closed','count_delta'])assert.ok(check.includes(block(rehearsal,tag)),tag);
assert.deepEqual(check.match(/^(?:BEGIN(?: [^;]+)?|ROLLBACK|COMMIT);$/gm),['BEGIN READ ONLY;','COMMIT;']);
assert.ok(check.endsWith("SELECT 'ROLE_EVIDENCE_CLOSED_INSTALL_VERIFIED' AS result;\nCOMMIT;\n"));
assert.deepEqual(projection.match(/^(?:BEGIN(?: [^;]+)?|ROLLBACK|COMMIT);$/gm),['BEGIN READ ONLY;','COMMIT;']);
assert.doesNotMatch(projection,/^\s*(?:ALTER|CREATE|INSERT|UPDATE|DELETE|TRUNCATE|DROP|GRANT|REVOKE)\b/im);
const q=projection.slice(projection.indexOf('WITH new_tables AS (')).split('\nCOMMIT;')[0].trim();
assert.ok(q.endsWith(';'));
const snap=n=>'CREATE TEMP TABLE '+n+' AS '+q;
const anchor='\\ir review-brokerage-role-evidence-schema.sql';
assert.ok(fixture.includes(anchor));
const guard=block(check,'evidence_closed');
const input=fixture.replace(anchor,`${snap('evidence_before')}
${anchor}
${guard}
${snap('evidence_after')}
DO $project$ BEGIN
 IF (SELECT security FROM evidence_before) IS DISTINCT FROM (SELECT security FROM evidence_after)
 THEN RAISE EXCEPTION 'Existing security changed in evidence installation fixture'; END IF;
END $project$;
-- Negative controls: old ACL and new noninternal trigger on an old table must be detected.
GRANT SELECT ON public.objecten TO anon;
${snap('evidence_acl_drift')}
DO $negative_acl$ BEGIN
 IF (SELECT security->>'relation_rights' FROM evidence_after) IS NOT DISTINCT FROM (SELECT security->>'relation_rights' FROM evidence_acl_drift)
 THEN RAISE EXCEPTION 'Projection missed old-table privilege drift'; END IF;
END $negative_acl$;
REVOKE SELECT ON public.objecten FROM anon;
CREATE TRIGGER evidence_negative_control BEFORE UPDATE ON public.objecten FOR EACH ROW EXECUTE FUNCTION bito_portal_private.review_role_evidence_guard();
${snap('evidence_trigger_drift')}
DO $negative_trigger$ BEGIN
 IF (SELECT security->>'triggers' FROM evidence_after) IS NOT DISTINCT FROM (SELECT security->>'triggers' FROM evidence_trigger_drift)
 THEN RAISE EXCEPTION 'Projection missed new ordinary trigger on old table'; END IF;
END $negative_trigger$;
DROP TRIGGER evidence_negative_control ON public.objecten;
SELECT 'ROLE_EVIDENCE_EXISTING_SECURITY_PROJECTION_PASS' AS result;
`).replaceAll('\\ir ','\\i scripts/portal/');
const r=spawnSync('psql',['-X','-v','ON_ERROR_STOP=1'],{input,encoding:'utf8',maxBuffer:4*1024*1024});
process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??'');
assert.equal(r.status,0);
assert.match(r.stdout,/ROLE_EVIDENCE_EXISTING_SECURITY_PROJECTION_PASS/);
assert.match(r.stdout,/ROLE_EVIDENCE_CLOSED_SCHEMA_DISPOSABLE_PASS/);
