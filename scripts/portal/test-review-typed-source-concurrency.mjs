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

const coverage=readFileSync(new URL('./review-typed-runtime-source-coverage.sql',import.meta.url),'utf8');
const privateNames=["accounts","agreement_document_releases","agreement_template_drafts","agreement_template_reviews","agreement_template_versions","brokerage_revisions","brokerage_role_confirmations","brokerage_role_conflict_reviews","brokerage_role_drafts","brokerage_role_evidence","brokerage_role_evidence_reviews","brokerage_role_evidence_withdrawals","brokerage_role_mandate_bindings","brokerage_streams","contact_access_events","exclusive_mandates","exclusive_release_pins","mandate_invites","mandate_renewal_proposals","media_drafts","media_releases","object_fee_metadata","object_terms_config_pins","object_terms_config_reviews","object_terms_configs","onboarding_corrections","onboarding_evidence_replacements","onboarding_nda_bindings","onboarding_nda_evidence","onboarding_reactivations","operator_profile_revisions","pilot_legal_evidence","platform_document_activations","prepared_media","prepared_media_source_bindings","publication_account_grants","publication_drafts","publication_relation_grants","publication_versions","publications","released_brochures","seller_permissions","settings","terms_evidence","terms_evidence_withdrawals","terms_release_pins","terms_version_withdrawals","terms_versions"];
const crmNames=["objecten","relaties","relatie_contactpersonen","user_roles"];
// Minimal production-shaped columns; data entirely fictional. A cascaded
// delete and a separate existing BEFORE trigger model indirect writers.
const crmSetup=`
CREATE TABLE public.relaties(id integer PRIMARY KEY,soft_deleted_at timestamptz,bedrijfsnaam text,kvk_nummer text,vestigingsadres text,vestigingspostcode text,vestigingsplaats text,vestigingsland text,notitie text);
CREATE TABLE public.objecten(id integer PRIMARY KEY,status text,is_archived boolean,soft_deleted_at timestamptz,verkoper_relatie_id integer,eigenaar_relatie_id integer,aanbieder_relatie_id integer,notitie text);
CREATE TABLE public.relatie_contactpersonen(id integer PRIMARY KEY,relatie_id integer REFERENCES public.relaties(id) ON DELETE CASCADE,email text,naam text,notitie text);
CREATE TABLE public.user_roles(user_id integer,role text,notitie text);
INSERT INTO public.relaties(id,bedrijfsnaam,notitie) VALUES(1,'Fictief','oud');
INSERT INTO public.objecten(id,status,is_archived,verkoper_relatie_id,notitie) VALUES(1,'beschikbaar',false,1,'oud');
INSERT INTO public.relatie_contactpersonen VALUES(1,1,'test@example.invalid','Fictief','oud');
INSERT INTO public.user_roles VALUES(1,'admin','oud');
CREATE FUNCTION public.fixture_existing_rewrite() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$BEGIN IF NEW.notitie='archive_by_trigger' THEN NEW.is_archived:=true;END IF;RETURN NEW;END$$;
CREATE TRIGGER fixture_existing_rewrite BEFORE UPDATE ON public.objecten FOR EACH ROW EXECUTE FUNCTION public.fixture_existing_rewrite();
`;
run(crmSetup+privateNames.map(t=>'CREATE TABLE bito_portal_private.'+t+'(id integer PRIMARY KEY,revision integer); INSERT INTO bito_portal_private.'+t+' VALUES(1,1);').join('\n')+
 crmNames.map(t=>'ALTER TABLE public.'+t+' ENABLE ROW LEVEL SECURITY; CREATE POLICY fixture_crm_writer ON public.'+t+' TO typed_writer_exec USING(true) WITH CHECK(true); GRANT SELECT,INSERT,UPDATE,DELETE ON public.'+t+' TO typed_writer_exec;').join('\n')+
 privateNames.map(t=>'ALTER TABLE bito_portal_private.'+t+' ENABLE ROW LEVEL SECURITY; CREATE POLICY fixture_private_writer ON bito_portal_private.'+t+' TO typed_writer_exec USING(true) WITH CHECK(true); GRANT SELECT,INSERT,UPDATE,DELETE ON bito_portal_private.'+t+' TO typed_writer_exec;').join('\n')+coverage);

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

 // Check every private source, then confirm normal CRM note edits continue.
 await hold(gate+'BEGIN; '+check,()=>{
  for(const t of privateNames)run(writer+'UPDATE bito_portal_private.'+t+' SET revision=2 WHERE id=1;','55P03');
  for(const t of crmNames)run(writer+"UPDATE public."+t+" SET notitie='vrij';");
  run(writer+"UPDATE public.objecten SET status='verkocht' WHERE id=1;",'55P03');
  run(writer+"UPDATE public.objecten SET notitie='archive_by_trigger' WHERE id=1;",'55P03');
  run(writer+"UPDATE public.relaties SET bedrijfsnaam='Gewijzigd' WHERE id=1;",'55P03');
  run(writer+"UPDATE public.relatie_contactpersonen SET email='new@example.invalid' WHERE id=1;",'55P03');
  run(writer+"UPDATE public.user_roles SET role='medewerker' WHERE user_id=1;",'55P03');
  run(writer+"DELETE FROM public.relaties WHERE id=1;",'55P03');
  run(writer+"INSERT INTO public.relaties(id) VALUES(2);",'55P03');
  run('TRUNCATE public.relaties CASCADE;','55P03|lock timeout');
  return 'ROLLBACK';
 });
 assert.equal(run("SELECT status||':'||is_archived||':'||notitie FROM public.objecten WHERE id=1;"),'beschikbaar:false:vrij');
 assert.equal(run("SELECT bedrijfsnaam||':'||notitie FROM public.relaties WHERE id=1;"),'Fictief:vrij');
 assert.equal(run("SELECT count(*) FROM public.relatie_contactpersonen;"),'1');
 await hold(writer+"BEGIN; UPDATE public.relatie_contactpersonen SET email='changed@example.invalid' WHERE id=1;",()=>{
  run(gate+check,'55P03');return 'ROLLBACK';
 });
 await hold(writer+"BEGIN; UPDATE public.objecten SET notitie='ordinary' WHERE id=1;",()=>{
  run(gate+check);return 'COMMIT';
 });
 await hold(writer+'BEGIN; DELETE FROM public.relaties WHERE id=1;',()=>{
  run(gate+check,'55P03');return 'ROLLBACK';
 });
 assert.equal(run("SELECT count(*) FROM public.relatie_contactpersonen;"),'1');
 console.log('PASS: all 48 private sources, four scoped CRM tables, normal notes, indirect BEFORE rewrite and cascade rollback');

 console.log('PASS: shared source writers, exclusive action, non-superuser gate without table grants, rollback and old snapshot denial');
}finally{
 run('DROP TABLE public.relatie_contactpersonen,public.objecten,public.relaties,public.user_roles CASCADE; DROP FUNCTION public.fixture_existing_rewrite(); DROP SCHEMA bito_portal_private CASCADE; DROP ROLE typed_gate_exec,typed_writer_exec,typed_untrusted;');
}
