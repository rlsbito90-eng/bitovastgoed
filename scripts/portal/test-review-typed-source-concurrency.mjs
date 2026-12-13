// Real concurrent sessions, with restricted non-superuser roles.
// No production URL, credentials or grants. Only the disposable CI database.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawn,spawnSync} from 'node:child_process';
assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.PGHOST,'127.0.0.1');
assert.equal(process.env.PGDATABASE,'typed_render_review');
const args=['-X','-qAt','-v','ON_ERROR_STOP=1'];
const header="\\set VERBOSITY verbose\nSET statement_timeout='5s'; SET lock_timeout='1s';\n";
function run(sql,expected){
 const r=spawnSync('psql',args,{input:header+sql+'\n',encoding:'utf8',timeout:10000});
 if(expected){assert.notEqual(r.status,0,r.stdout);assert.match(r.stderr,new RegExp(expected),r.stderr);}
 else assert.equal(r.status,0,r.stderr);
 return r.stdout?.trim();
}
async function hold(sql,operation){
 const child=spawn('psql',args,{stdio:['pipe','pipe','pipe']});
 let output='',errors='';
 child.stderr.on('data',d=>{errors+=d.toString();});
 const ready=new Promise((resolve,reject)=>{
  const t=setTimeout(()=>reject(Error('Concurrent session readiness timeout: '+errors)),10000);
  child.stdout.on('data',d=>{output+=d.toString();if(output.includes('HOLDER_READY')){clearTimeout(t);resolve();}});
  child.once('error',e=>{clearTimeout(t);reject(e);});
  child.once('exit',code=>{clearTimeout(t);reject(Error('Holder exited '+code+': '+errors));});
 });
 const ended=new Promise(resolve=>child.once('close',code=>resolve(code)));
 try{
  child.stdin.write(header+sql+"\nSELECT 'HOLDER_READY';\n");
  await ready;
  const decision=operation();
  assert.ok(['COMMIT','ROLLBACK'].includes(decision));
  child.stdin.end(decision+';\n\\q\n');
  assert.equal(await ended,0,errors);
 }finally{if(child.exitCode===null){child.kill();await ended;}}
}
const src=readFileSync(new URL('./review-typed-runtime-hooks.sql',import.meta.url),'utf8');
const start=src.indexOf('CREATE FUNCTION bito_portal_private.review_typed_source_gate()');
const end=src.indexOf('-- The fixture installs these',start);
assert.ok(start>=0&&end>start);
const helpers=src.slice(start,end);
run(`
CREATE SCHEMA bito_portal_private;
CREATE ROLE typed_gate_exec NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
CREATE ROLE typed_writer_exec NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
CREATE ROLE typed_untrusted NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
CREATE TABLE bito_portal_private.fixture_source(id integer primary key, revision integer not null);
INSERT INTO bito_portal_private.fixture_source VALUES(1,1),(2,1);
ALTER TABLE bito_portal_private.fixture_source ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.fixture_source FORCE ROW LEVEL SECURITY;
CREATE POLICY fixture_writer ON bito_portal_private.fixture_source TO typed_writer_exec USING (true) WITH CHECK (true);
`+helpers+`
REVOKE ALL ON FUNCTION bito_portal_private.review_typed_source_gate() FROM PUBLIC;
REVOKE ALL ON FUNCTION bito_portal_private.review_typed_source_writer() FROM PUBLIC;
CREATE TRIGGER fixture_source_writer BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON bito_portal_private.fixture_source FOR EACH STATEMENT EXECUTE FUNCTION bito_portal_private.review_typed_source_writer();
ALTER TABLE bito_portal_private.fixture_source ENABLE ALWAYS TRIGGER fixture_source_writer;
GRANT USAGE ON SCHEMA bito_portal_private TO typed_gate_exec,typed_writer_exec,typed_untrusted;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_source_gate() TO typed_gate_exec;
GRANT SELECT,INSERT,UPDATE,DELETE ON bito_portal_private.fixture_source TO typed_writer_exec;
DO $$BEGIN
 IF has_table_privilege('typed_gate_exec','bito_portal_private.fixture_source','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,MAINTAIN')
 OR has_function_privilege('typed_writer_exec','bito_portal_private.review_typed_source_gate()','EXECUTE')
 OR has_function_privilege('typed_untrusted','bito_portal_private.review_typed_source_gate()','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected privilege';END IF;
END$$;
`);
const gate="SET SESSION AUTHORIZATION typed_gate_exec; ";
const writer="SET SESSION AUTHORIZATION typed_writer_exec; ";
const check="SELECT bito_portal_private.review_typed_source_gate();";
const update=id=>"UPDATE bito_portal_private.fixture_source SET revision=revision+1 WHERE id="+id+";";
try{
 // Ordinary independent writers can coexist; exclusive action fails fast.
 await hold(writer+'BEGIN; '+update(1),()=>{
  run(writer+update(2));run(gate+check,'55P03');return 'COMMIT';
 });
 assert.equal(run("SELECT sum(revision) FROM bito_portal_private.fixture_source;"),'4');
 run(gate+check);
 // Gate first: all DML, including direct insert/delete and owner truncate,
 // is refused before modifying the source. No broad gate table privileges.
 await hold(gate+'BEGIN; '+check,()=>{
  run(writer+update(1),'55P03');
  run(writer+'INSERT INTO bito_portal_private.fixture_source VALUES(3,1);','55P03');
  run(writer+'DELETE FROM bito_portal_private.fixture_source WHERE id=2;','55P03');
  run('TRUNCATE bito_portal_private.fixture_source;','55P03|lock timeout');
  return 'ROLLBACK';
 });
 assert.equal(run("SELECT count(*)||':'||sum(revision) FROM bito_portal_private.fixture_source;"),'2:4');
 run(writer+update(1));
 run(gate+'BEGIN ISOLATION LEVEL REPEATABLE READ; '+check,'42501');
 run(gate+'UPDATE bito_portal_private.fixture_source SET revision=99;','42501');
 run('SET SESSION AUTHORIZATION typed_untrusted; '+check,'42501');
 console.log('PASS: shared source writers, exclusive action, non-superuser gate without table grants, rollback and old snapshot denial');
}finally{
 run('DROP SCHEMA bito_portal_private CASCADE; DROP ROLE typed_gate_exec,typed_writer_exec,typed_untrusted;');
}
