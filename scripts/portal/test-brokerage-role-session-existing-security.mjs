import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const load=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const fixture=load('./test-brokerage-role-session-nonsuper.sql');
const projection=load('./check-brokerage-role-session-existing-security.sql');
const check=load('./check-brokerage-role-session-closed-install.sql');
const q=projection.slice(projection.indexOf('WITH new_roles AS (')).split('\nCOMMIT;')[0].trim();
assert.ok(q.endsWith(';'));
const snapshot='CREATE TEMP TABLE existing_security_before AS '+q;
const after='CREATE TEMP TABLE existing_security_after AS '+q;
const drift='CREATE TEMP TABLE existing_security_drift AS '+q;
const a=check.indexOf('DO $transport_sources$'),b=check.indexOf('END $transport_sources$;',a);
assert.ok(a>=0&&b>a);
const exactSources=check.slice(a,b+'END $transport_sources$;'.length);
const input=fixture.replace('SET SESSION AUTHORIZATION bito_fixture_installer;',snapshot+'\nSET SESSION AUTHORIZATION bito_fixture_installer;').replace('RESET SESSION AUTHORIZATION;',`RESET SESSION AUTHORIZATION;
${exactSources}
${after}
DO $projection$ BEGIN
 IF (SELECT to_jsonb(t) FROM existing_security_before t) IS DISTINCT FROM (SELECT to_jsonb(t) FROM existing_security_after t)
 THEN RAISE EXCEPTION 'Existing security changed in restricted transport fixture'; END IF;
END $projection$;
-- Negative control: an unintended grant to an existing role must change hash.
GRANT SELECT ON public.objecten TO anon;
${drift}
DO $negative$ BEGIN
 IF (SELECT relation_rights FROM existing_security_before) IS NOT DISTINCT FROM (SELECT relation_rights FROM existing_security_drift)
 THEN RAISE EXCEPTION 'Projection missed existing role privilege drift'; END IF;
END $negative$;
REVOKE SELECT ON public.objecten FROM anon;
SELECT 'ROLE_SESSION_EXISTING_SECURITY_PROJECTION_PASS' AS result;
`).replaceAll('\\ir ','\\i scripts/portal/');
assert.notEqual(input,fixture);
const r=spawnSync('psql',['-X','-v','ON_ERROR_STOP=1'],{input,encoding:'utf8',maxBuffer:4*1024*1024});
process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??'');
assert.equal(r.status,0);
assert.match(r.stdout,/ROLE_SESSION_EXISTING_SECURITY_PROJECTION_PASS/);
assert.match(r.stdout,/ROLE_SESSION_NONSUPER_DISPOSABLE_PASS/);
