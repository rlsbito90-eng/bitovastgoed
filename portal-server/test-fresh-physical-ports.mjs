import assert from 'node:assert/strict';
import test from 'node:test';
import {randomBytes,createHash} from 'node:crypto';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFreshMediaWorker,MEDIA_SOURCE_SQL,MEDIA_STORE_SQL} from './fresh-media-worker.mjs';
import postgres from 'postgres';
import {assertFreshStagingQuery} from './fresh-staging-db.mjs';

const crmPort=Number(process.env.FRESH_CI_CRM_PORT),authPort=Number(process.env.FRESH_CI_AUTH_PORT);
assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.GITHUB_HEAD_REF,'feat/investeerdersportal-fundering');
assert.ok([crmPort,authPort].every(p=>Number.isInteger(p)&&p>0&&p<65536)&&crmPort!==authPort);
const db=(port,database,username,password)=>postgres({host:'127.0.0.1',port,database,username,password,ssl:false,max:1,prepare:false,connect_timeout:5,connection:{statement_timeout:5000},debug:false});
const admin=db(crmPort,'portal_ci','postgres','disposable_ci_only');
const authAdmin=db(authPort,'portal_auth_ci','postgres','disposable_ci_only');
const actor='00000000-0000-4000-8000-000000000001',object='00000000-0000-4000-8000-000000000014',prior='00000000-0000-4000-8000-000000000012';
const issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
const specs=[
 ['publication','bito_portal_internal_publication','portal_ci_fresh_internal_ingress','bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb)','select bito_portal_private.runtime_internal_publication($1::uuid,$2::uuid,$3::text::jsonb) as result',[actor,object,JSON.stringify({actie:'lezen',objectId:object})],r=>assert.equal(r[0].result.concept.revision,4)],
 ['followup','bito_portal_internal_followup','portal_ci_fresh_followup_ingress','bito_portal_private.runtime_interest_followups(uuid,jsonb)','select bito_portal_private.runtime_interest_followups($1::uuid,$2::text::jsonb) as result',[actor,JSON.stringify({actie:'interesse_historie',objectId:prior,relatieId:null,cursor:null})],r=>assert.ok(r[0].result.items.length>0)],
 ['legal','bito_portal_legal_admin','portal_ci_fresh_legal_admin_ingress','bito_portal_private.runtime_platform_activation_status(uuid)','select bito_portal_private.runtime_platform_activation_status($1::uuid) as result',[actor],r=>assert.ok(r[0].result)],
 ['live','bito_portal_live_access','portal_ci_fresh_live_ingress','bito_portal_private.runtime_v1_live_access(text,text,text)','select bito_portal_private.runtime_v1_live_access($1::text,$2::text,$3::text) as allowed',[issuer,'fresh-lifecycle-fixture','fresh@example.invalid'],r=>assert.equal(r[0].allowed,false)],
 ['offer','bito_portal_offer_reader','portal_ci_fresh_ingress','bito_portal_private.runtime_v1_offer_page(text,text,text,uuid,integer)','select item from bito_portal_private.runtime_v1_offer_page($1::text,$2::text,$3::text,$4::uuid,$5::integer)',[issuer,'fresh-lifecycle-fixture','fresh@example.invalid',null,25],r=>assert.equal(r.length,0)],
 ['budget','bito_portal_budget_worker','portal_ci_fresh_budget_ingress','bito_portal_private.consume_request_budget(text,text)','select bito_portal_private.consume_request_budget($1::text,$2::text) as allowed',['seller','c'.repeat(64)],r=>assert.equal(typeof r[0].allowed,'boolean')]
];
const connections=[];
async function provision(root,role,schema,signature,port,database,reviewedIngress=null){
 assert.match(role,/^bito_portal_[a-z_]+$/);
 assert.match(signature,/^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*\([a-z0-9_,]*\)$/);
 if(reviewedIngress){const [g]=await root`select has_function_privilege(${reviewedIngress},${signature},'EXECUTE') as allowed`;assert.equal(g.allowed,true);}
 const password=randomBytes(32).toString('hex');
 // Password is generated locally, not from user input, and is never logged.
 await root.unsafe("create role "+role+" login noinherit nobypassrls nosuperuser nocreatedb nocreaterole password '"+password+"'");
 await root.unsafe('grant usage on schema '+schema+' to '+role);
 await root.unsafe('grant execute on function '+signature+' to '+role);
 const connection=db(port,database,role,password);connections.push(connection);
 const [who]=await connection`select current_user::text as role,session_user::text as login,current_database() as db`;
 assert.deepEqual({...who},{role,login:role,db:database});
 return connection;
}
test('fresh CRM and session store use different physical databases and narrowly granted login roles',async()=>{
 try{
  const [crm]=await admin`select current_database() as db,to_regnamespace('bito_portal_private') is not null as crm,to_regnamespace('bito_connect_auth') is not null as auth`;
  const [external]=await authAdmin`select current_database() as db,to_regnamespace('bito_portal_private') is not null as crm,to_regnamespace('bito_connect_auth') is not null as auth`;
  assert.deepEqual({...crm},{db:'portal_ci',crm:true,auth:false});
  assert.deepEqual({...external},{db:'portal_auth_ci',crm:false,auth:true});
  for(const [kind,role,ingress,signature,statement,params,check] of specs){
   const connection=await provision(admin,role,'bito_portal_private',signature,crmPort,'portal_ci',ingress);
   assertFreshStagingQuery(kind,statement,params);
   check(await connection.unsafe(statement,params));
   await assert.rejects(connection.unsafe('select * from bito_portal_private.accounts'),{code:'42501'});
   await assert.rejects(connection.unsafe('select * from public.relaties'),{code:'42501'});
   const other=kind==='publication'?specs[1]:specs[0];
   await assert.rejects(connection.unsafe(other[4],other[5]),{code:'42501'});
   assert.throws(()=>assertFreshStagingQuery(kind,other[4],other[5]));
  }
  // Actual worker, actual fresh SQL transport, actual temporary source file.
  const mediaRole='bito_portal_media_worker',mediaObject='00000000-0000-4000-8000-000000000013',sourceId='00000000-0000-4000-8000-000000000099';
  const media=await provision(admin,mediaRole,'bito_portal_private','bito_portal_private.runtime_media_source(uuid,uuid,integer,text,uuid)',crmPort,'portal_ci','portal_ci_fresh_media_ingress');
  const storeSignature='bito_portal_private.runtime_store_prepared_media(uuid,uuid,integer,text,uuid,jsonb,text,bytea)';
  const [g]=await admin`select has_function_privilege('portal_ci_fresh_media_ingress',${storeSignature},'EXECUTE') as allowed`;
  assert.equal(g.allowed,true);
  await admin.unsafe('grant execute on function '+storeSignature+' to '+mediaRole);
  const [publication]=await admin`select id,revision from bito_portal_private.publications where object_id=${mediaObject}`;
  assert.equal(publication.revision,6);
  const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aY1sAAAAASUVORK5CYII=','base64');
  const sha=b=>createHash('sha256').update(b).digest('hex');
  const root=await mkdtemp(join(tmpdir(),'bito-fresh-physical-'));
  try{
   await mkdir(join(root,mediaObject,'fotos'),{recursive:true});
   const key=mediaObject+'/fotos/fixture.png';
   await writeFile(join(root,key),image,{flag:'wx'});
   const worker=createFreshMediaWorker({
    db:{async query(statement,values){assertFreshStagingQuery('media',statement,values);return {rows:await media.unsafe(statement,values)};}},
    async readImmutable(d){assert.equal(d.path,key);const bytes=await readFile(join(root,key));return {bytes,sourceVersion:d.sourceVersion,immutableVersion:'exclusive-create-ci-fixture',sha256:sha(bytes)};},
    // Synthetic validation only: independent production sanitizer remains open.
    async validateAndPrepare(x){return {validated:true,sourceSha256:x.sha256,mime:'image/png',bytes:x.bytes};}
   });
   const request={actor,objectId:mediaObject,publicationId:publication.id,revision:6,source:'foto',sourceId};
   const asset=await worker(request);
   assert.equal(await worker(request),asset);
   const [stored]=await admin`select a.active,encode(a.digest,'hex') as digest,p.revision,p.status from bito_portal_private.prepared_media a join bito_portal_private.publications p on p.object_id=a.object_id where a.id=${asset}`;
   assert.deepEqual({...stored},{active:true,digest:sha(image),revision:6,status:'concept'});
   await assert.rejects(worker({...request,revision:5}),/Media source unavailable/);
   await assert.rejects(media.unsafe('select * from bito_portal_private.prepared_media'),{code:'42501'});
   await assert.rejects(media.unsafe(specs[0][4],specs[0][5]),{code:'42501'});
  }finally{await rm(root,{recursive:true,force:true});}
  const session=await provision(authAdmin,'bito_portal_external_session','bito_connect_auth','bito_connect_auth.session_exists(uuid,uuid)',authPort,'portal_auth_ci');
  const user='00000000-0000-4000-8000-000000000003',sid='30000000-0000-4000-8000-000000000002';
  const sql='select bito_connect_auth.session_exists($1::uuid,$2::uuid) as allowed';
  assertFreshStagingQuery('session',sql,[user,sid]);
  assert.equal((await session.unsafe(sql,[user,sid]))[0].allowed,true);
  assert.equal((await session.unsafe(sql,[actor,sid]))[0].allowed,false);
  await assert.rejects(session.unsafe('select * from auth.sessions'),{code:'42501'});
  await authAdmin`update auth.sessions set not_after=now()-interval '1 second' where id=${sid}`;
  assert.equal((await session.unsafe(sql,[user,sid]))[0].allowed,false);
  await authAdmin`update auth.sessions set not_after=null where id=${sid}`;
  assert.equal((await session.unsafe(sql,[user,sid]))[0].allowed,true);
  await authAdmin`delete from auth.sessions where id=${sid}`;
  assert.equal((await session.unsafe(sql,[user,sid]))[0].allowed,false);
 }finally{
  await Promise.all([...connections,admin,authAdmin].map(c=>c.end({timeout:5})));
 }
});
