// Separate actual PostgreSQL connections; only the disposable CI service.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
const args=['-X','-qAt','-v','ON_ERROR_STOP=1'];
const header="\\set VERBOSITY verbose\nSET statement_timeout='8s'; SET lock_timeout='1s';\n";
const pub='20000000-0000-4000-8000-000000000701';
const sellerPub='20000000-0000-4000-8000-000000000702';
const perm='20000000-0000-4000-8000-000000000802';
const sellerPerm='20000000-0000-4000-8000-000000000801';
const actor='20000000-0000-4000-8000-000000000001';
const term='20000000-0000-4000-8000-000000000707';
const owner='SET SESSION AUTHORIZATION bito_fixture_installer;\n';
const bid="SELECT bito_portal_private.runtime_bid_api('fixture-issuer','fixture-subject',jsonb_build_object('actie','bod','id','"+pub+"','revision',1,'requestId','20000000-0000-4000-8000-000000000899','bevestigd',true,'bod',jsonb_build_object('bedrag',285000,'karakter','indicatief','kosten','kk','financiering','geen','dd','ja','geldigTot',to_char((now() at time zone 'Europe/Amsterdam')::date+5,'YYYY-MM-DD'),'levering',NULL,'voorwaarden','Fictief')));";
const publication="SELECT bito_portal_private.runtime_v1_internal_publication_command('"+actor+"','publiceren','"+sellerPub+"',NULL,0,NULL,NULL,1);";
const writer=(id)=>"UPDATE bito_portal_private.seller_permissions SET revoked_at=clock_timestamp() WHERE id='"+id+"';";
function run(sql,expected){
 const r=spawnSync('psql',args,{input:header+sql+'\n',encoding:'utf8',timeout:12000});
 if(expected){assert.notEqual(r.status,0,r.stdout);assert.match(r.stderr,new RegExp(expected),r.stderr);}
 else assert.equal(r.status,0,r.stderr);
 return r.stdout?.trim();
}
async function hold(sql,operation){
 const child=spawn('psql',args,{stdio:['pipe','pipe','pipe']});
 let output='',errors='';
 child.stderr.on('data',d=>{errors+=d.toString();});
 const ready=new Promise((resolve,reject)=>{
  const t=setTimeout(()=>reject(Error('Concurrent session readiness timeout: '+errors)),12000);
  child.stdout.on('data',d=>{output+=d.toString();if(output.includes('HOLDER_READY')){clearTimeout(t);resolve();}});
  child.once('error',e=>{clearTimeout(t);reject(e);});
  child.once('exit',code=>{clearTimeout(t);reject(Error('Holder exited '+code+': '+errors));});
 });
 const ended=new Promise(resolve=>child.once('close',code=>resolve(code)));
 try{
  child.stdin.write(header+owner+'BEGIN;\n'+sql+"\nSELECT 'HOLDER_READY';\n");
  await ready;
  const decision=operation();
  assert.ok(['COMMIT','ROLLBACK'].includes(decision));
  child.stdin.end(decision+';\n\\q\n');
  assert.equal(await ended,0,errors);
 }finally{if(child.exitCode===null){child.kill();await ended;}}
}
export async function testConcurrency(){
 assert.equal(process.env.GITHUB_ACTIONS,'true');
 assert.equal(process.env.PGHOST,'127.0.0.1');
 assert.equal(process.env.PGDATABASE,'portal_ci');
 // Restore only the synthetic fixtures to an eligible state.
 run("UPDATE bito_portal_private.publications SET status='gepubliceerd',revision=1 WHERE id='"+pub+"'; DELETE FROM bito_portal_private.terms_evidence_withdrawals; DELETE FROM bito_portal_private.terms_version_withdrawals WHERE version_id='"+term+"';");
 const counts=()=>run("SELECT (SELECT count(*) FROM public.biedingen)||':'||(SELECT count(*) FROM bito_portal_private.bid_receipts)||':'||(SELECT count(*) FROM bito_portal_private.interest_events);");
 const before=counts();
 // Writer starts first: in-flight revocation prevents new bid immediately.
 await hold(writer(perm),()=>{run(owner+bid,'55P03');return 'COMMIT';});
 // After commit the legal predicate, not lock contention, rejects the bid.
 run(owner+bid,'42501');assert.equal(counts(),before);
 run("UPDATE bito_portal_private.seller_permissions SET revoked_at=NULL WHERE id='"+perm+"';");
 // Bid starts first: writer cannot change the legal source during the action.
 await hold(bid,()=>{run(owner+writer(perm),'55P03');return 'ROLLBACK';});
 assert.equal(counts(),before);
 run(owner+writer(perm));
 run(owner+bid,'42501');assert.equal(counts(),before);
 run("UPDATE bito_portal_private.seller_permissions SET revoked_at=NULL WHERE id='"+perm+"';");
 // Direct CRM/mandate writer versus the exact publication command.
 run("UPDATE bito_portal_private.publications SET status='concept',revision=0,released_revision=NULL WHERE id='"+sellerPub+"'; DELETE FROM bito_portal_private.publication_versions WHERE publication_id='"+sellerPub+"'; DELETE FROM bito_portal_private.exclusive_release_pins WHERE publication_id='"+sellerPub+"';");
 await hold(writer(sellerPerm),()=>{run(owner+publication,'55P03');return 'ROLLBACK';});
 assert.equal(run("SELECT count(*) FROM bito_portal_private.publication_versions WHERE publication_id='"+sellerPub+"';"),'0');
 assert.match(run(owner+publication),/gepubliceerd/);
 // Old snapshots are not accepted by this conservative lock strategy.
 run(owner+'BEGIN ISOLATION LEVEL REPEATABLE READ; SELECT bito_portal_private.review_role_lock_sources();','42501');
 console.log('EXACT_RUNTIME_CONCURRENT_WRITERS_PASS');
}
