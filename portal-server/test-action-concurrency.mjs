import assert from 'node:assert/strict';
import postgres from 'postgres';

// Only the already-created, disposable PostgreSQL fixture is accepted.
// No new login or credential is provisioned. SET LOCAL ROLE exercises the
// existing restricted worker privileges inside test transactions.
const env=process.env;
assert.equal(env.PGHOST,'127.0.0.1');
assert.equal(env.PGDATABASE,'portal_ci');
assert.equal(env.PGUSER,'postgres');
assert.equal(env.PGPASSWORD,'disposable_ci_only');
assert.match(env.PGPORT??'',/^[0-9]+$/);
assert.ok(Number(env.PGPORT)>0&&Number(env.PGPORT)<65536);
for(const k of ['PGSERVICE','PGSERVICEFILE','PGHOSTADDR','PGOPTIONS'])assert.ok(!env[k]);
const db=postgres({host:'127.0.0.1',port:Number(env.PGPORT),database:'portal_ci',username:env.PGUSER,password:env.PGPASSWORD,ssl:false,max:3,prepare:false,connect_timeout:5});
const issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',subject='synthetic-verified-source-http',email='legal-source@example.invalid';
const actor='00000000-0000-4000-8000-000000000001',object='20000000-0000-4000-8000-000000000161';
const roles={terms:'set local role portal_ci_terms_worker',action:'set local role portal_ci_v1_action_worker',contact:'set local role portal_ci_contact_control_worker',publication:'set local role portal_ci_internal_publication'};
let a,b;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function start(conn,role){await conn.unsafe('begin');await conn.unsafe("set local statement_timeout='10000ms'");await conn.unsafe(roles[role]);}
async function blockedBy(waiter,holder){
 for(let i=0;i<60;i++){
  const [r]=await db`select ${holder}::int=any(pg_blocking_pids(${waiter}::int)) as blocked`;
  if(r.blocked)return;
  await pause(50);
 }
 throw Error('Expected transaction to wait for the other transaction');
}
const settled=q=>q.then(rows=>({rows}),error=>({error}));
async function rollback(conn){if(conn)await conn.unsafe('rollback').catch(()=>{});}
try{
 const [f]=await db`select p.id,p.revision,p.released_revision,c.revision as config_revision,a.relatie_id,a.contactpersoon_id
 from bito_portal_private.publications p join bito_portal_private.object_terms_configs c on c.publication_id=p.id
 cross join bito_portal_private.accounts a
 where p.object_id=${object}::uuid and p.status='gepubliceerd' and a.identity_issuer=${issuer} and a.identity_subject=${subject} and a.status='goedgekeurd'`;
 assert.ok(f&&f.revision===f.released_revision);
 const id=f.id,revision=f.released_revision;
 const cmd={actie:'lezen',soort:'object_nda',id,revision};
 const [read]=await db`select bito_portal_private.runtime_object_terms(${issuer},${subject},${db.json(cmd)}) as result`;
 assert.equal(read.result.status,'akkoord_verplicht');
 const acceptance={...cmd,actie:'bevestigen',versie:read.result.versie,hash:read.result.hash,bevoegd:true,akkoord:true};
 a=await db.reserve();b=await db.reserve();
 const [{pid:ap}]=await a`select pg_backend_pid() as pid`,[{pid:bp}]=await b`select pg_backend_pid() as pid`;

 // A real agreement and interest transaction holds the shared authority lock.
 // The competing contact block must wait. Both sides roll back so that the
 // subsequent browser acceptance still starts with a fresh locked offer.
 await start(a,'terms');
 const [proof]=await a`select bito_portal_private.runtime_object_terms(${issuer},${subject},${a.json(acceptance)}) as result`;
 assert.ok(proof.result.bewijs);
 await a.unsafe(roles.action);
 const [interest]=await a`select bito_portal_private.runtime_v1_action(${issuer},${subject},${email},${a.json({actie:'interesse',id,revision})}) as result`;
 assert.ok(interest.result.bewijs);
 await start(b,'contact');
 const pendingBlock=settled(b`select bito_portal_private.runtime_contact_control(${actor}::uuid,${f.relatie_id}::uuid,${f.contactpersoon_id}::uuid,0,true,'Synthetic concurrent block') as result`);
 await blockedBy(bp,ap);
 await a.unsafe('rollback');
 const block=await pendingBlock;
 assert.ifError(block.error);
 assert.equal(block.rows[0].result.geblokkeerd,true);
 await b.unsafe('rollback');

 // In the opposite order a publication pause is committed before an already
 // waiting confirmation. The confirmation must fail, not create new evidence.
 await start(a,'publication');
 const [paused]=await a`select bito_portal_private.runtime_internal_publication(${actor}::uuid,${object}::uuid,${a.json({actie:'pauzeren',objectId:object,id,expectedRevision:revision})}) as result`;
 const pausedRevision=paused.result.concept.revision;
 await start(b,'terms');
 const pendingAcceptance=settled(b`select bito_portal_private.runtime_object_terms(${issuer},${subject},${b.json(acceptance)}) as result`);
 await blockedBy(bp,ap);
 await a.unsafe('commit');
 const denied=await pendingAcceptance;
 assert.ok(denied.error);
 assert.equal(denied.error.code,'42501');
 assert.match(denied.error.message,/terms_not_available/);
 await b.unsafe('rollback');
 // Explicitly republish the same reviewed synthetic configuration. Historical
 // revisions are retained; the original uncommitted proof was not recorded.
 await start(a,'publication');
 const [released]=await a`select bito_portal_private.runtime_internal_publication(${actor}::uuid,${object}::uuid,${a.json({actie:'publiceren',objectId:object,id,expectedRevision:pausedRevision,expectedConfigRevision:f.config_revision})}) as result`;
 assert.equal(released.result.concept.status,'gepubliceerd');
 await a.unsafe('commit');
 const [after]=await db`select bito_portal_private.runtime_object_terms(${issuer},${subject},${db.json({...cmd,revision:released.result.concept.revision})}) as result`;
 assert.equal(after.result.status,'akkoord_verplicht');
 console.log('PASS: concurrent contact block waits for transaction; committed pause rejects waiting agreement without evidence; explicit republication preserves fresh browser flow');
}finally{
 await Promise.all([rollback(a),rollback(b)]);
 a?.release();b?.release();
 await db.end({timeout:5});
}
