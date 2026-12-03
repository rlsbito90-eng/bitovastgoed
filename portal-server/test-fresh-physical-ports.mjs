import {verifyFreshSellerBrowser} from './fresh-seller-browser.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomBytes,createHash} from 'node:crypto';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFreshMediaWorker,MEDIA_SOURCE_SQL,MEDIA_STORE_SQL} from './fresh-media-worker.mjs';
import postgres from 'postgres';
import {verifyFreshSecurityRegression} from './fresh-security-regression.mjs';
import {assertFreshStagingQuery,freshStagingPortInventory} from './fresh-staging-db.mjs';

const crmPort=Number(process.env.FRESH_CI_CRM_PORT),authPort=Number(process.env.FRESH_CI_AUTH_PORT);
assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.GITHUB_HEAD_REF,'feat/investeerdersportal-fundering');
assert.ok([crmPort,authPort].every(p=>Number.isInteger(p)&&p>0&&p<65536)&&crmPort!==authPort);
const db=(port,database,username,password)=>postgres({host:'127.0.0.1',port,database,username,password,ssl:false,max:username==='bito_portal_action_worker'?2:1,prepare:false,connect_timeout:5,connection:{statement_timeout:5000},debug:false});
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
const connections=[],byRole=new Map();
async function provision(root,role,schema,signature,port,database,reviewedIngress=null){
 assert.match(role,/^bito_portal_[a-z_]+$/);
 assert.match(signature,/^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*\([a-z0-9_,]*\)$/);
 if(reviewedIngress){const [g]=await root`select has_function_privilege(${reviewedIngress},${signature},'EXECUTE') as allowed`;assert.equal(g.allowed,true);}
 const password=randomBytes(32).toString('hex');
 // Password is generated locally, not from user input, and is never logged.
 await root.unsafe("create role "+role+" login noinherit nobypassrls nosuperuser nocreatedb nocreaterole password '"+password+"'");
 await root.unsafe('grant usage on schema '+schema+' to '+role);
 await root.unsafe('grant execute on function '+signature+' to '+role);
 const connection=db(port,database,role,password);connections.push(connection);byRole.set(role,connection);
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

  // Security regression: every fixed transport statement must map to a
  // reviewed SQL entrypoint; every physical login receives exactly its own
  // functions, even where an earlier rehearsal combined several ingresses.
  const approved={
   live:'portal_ci_fresh_live_ingress',receipt:'portal_ci_fresh_receipt_ingress',history:'portal_ci_fresh_internal_history_ingress',
   account:'portal_ci_fresh_account_ingress',legal:'portal_ci_fresh_legal_admin_ingress',mandate:'portal_ci_fresh_mandate_ingress',
   seller:'portal_ci_fresh_seller_ingress',publication:'portal_ci_fresh_internal_ingress',session:null,followup:'portal_ci_fresh_followup_ingress',
   brochure:'portal_ci_fresh_brochure_worker',media:'portal_ci_fresh_media_ingress',mandateTasks:'portal_ci_fresh_mandate_task_ingress',accountNotifications:'portal_ci_fresh_notification_ingress',
   mailPreview:'portal_ci_fresh_mail_ingress',status:'portal_ci_fresh_registration_ingress',offer:'portal_ci_fresh_ingress',
   action:'portal_ci_fresh_ingress',preferences:'portal_ci_fresh_ingress',budget:'portal_ci_fresh_budget_ingress',
   terms:'portal_ci_fresh_ingress',onboarding:'portal_ci_fresh_registration_ingress'
  };
  const inventory=freshStagingPortInventory();
  assert.deepEqual(Object.keys(inventory).sort(),Object.keys(approved).sort());
  assert.equal(new Set(Object.values(inventory).map(v=>v.role)).size,Object.keys(inventory).length);
  function signature(statement){
   const m=statement.match(/\b((?:bito_portal_private|bito_connect_auth)\.[a-z_][a-z0-9_]*)\(([^)]*)\)/);
   assert.ok(m,'Missing static function');
   const args=m[2]?m[2].split(',').map(a=>{assert.match(a,/^\$\d+(?:::[a-z0-9_]+)+$/);return a.split('::').at(-1);}):[];
   return m[1]+'('+args.join(',')+')';
  }
  for(const [kind,spec] of Object.entries(inventory)){
   const isSession=kind==='session',root=isSession?authAdmin:admin,schema=isSession?'bito_connect_auth':'bito_portal_private';
   const sigs=spec.queries.map(([q])=>signature(q));
   const expected=[];
   for(const sig of sigs){
    const [f]=await root`select p.oid::text as oid,p.prosecdef as definer,p.proconfig as config from pg_proc p where p.oid=to_regprocedure(${sig})`;
    assert.ok(f?.definer,kind+': '+sig+' must be controlled definer');
    assert.ok(f.config?.some(x=>x.startsWith('search_path=')),kind+': missing fixed search path');
    if(approved[kind]){
     const [a]=await root`select has_function_privilege(${approved[kind]},${sig},'EXECUTE') as allowed`;
     assert.equal(a.allowed,true,kind+': unreviewed entrypoint '+sig);
    }
    expected.push(f.oid);
   }
   const connection=byRole.get(spec.role)??await provision(root,spec.role,schema,sigs[0],isSession?authPort:crmPort,isSession?'portal_auth_ci':'portal_ci',approved[kind]);
   for(const sig of sigs)await root.unsafe('grant execute on function '+sig+' to '+spec.role);
   const grants=await connection`select p.oid::text as oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname=${schema} and has_function_privilege(current_user,p.oid,'EXECUTE')`;
   assert.deepEqual(grants.map(x=>x.oid).sort(),[...new Set(expected)].sort(),kind+': unexpected function privilege');
   const [flags]=await connection`select rolcanlogin,rolsuper,rolinherit,rolbypassrls,rolcreaterole,rolcreatedb,rolreplication from pg_roles where rolname=current_user`;
   assert.deepEqual({...flags},{rolcanlogin:true,rolsuper:false,rolinherit:false,rolbypassrls:false,rolcreaterole:false,rolcreatedb:false,rolreplication:false},kind);
   const [membership]=await connection`select count(*)::integer as n from pg_auth_members where member=(select oid from pg_roles where rolname=current_user)`;
   assert.equal(membership.n,0,kind+': inherited roles');
   const tableGrants=await connection`select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p','v','m') and (n.nspname=${schema} or (n.nspname='auth' and c.relname in ('users','sessions')) or (n.nspname='public' and c.relname in ('relaties','relatie_contactpersonen','objecten','object_pipeline','taken','biedingen','notification_events','notification_deliveries'))) and (has_any_column_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES') or has_table_privilege(current_user,c.oid,'DELETE,TRUNCATE,TRIGGER'))`;
   assert.deepEqual(tableGrants.map(x=>x.relname),[],kind+': direct table privilege');
   assert.equal((await connection`select has_schema_privilege(current_user,${schema},'CREATE') as allowed`)[0].allowed,false,kind+': schema CREATE');
   assert.throws(()=>assertFreshStagingQuery(kind,'select 1',[]));
  }
  const internal=byRole.get('bito_portal_account_admin'),internalSid='30000000-0000-4000-8000-000000000001';
  const crmSql='select bito_portal_private.runtime_internal_session_exists($1::uuid,$2::uuid) as allowed';
  assertFreshStagingQuery('account',crmSql,[actor,internalSid]);
  assert.equal((await internal.unsafe(crmSql,[actor,internalSid]))[0].allowed,true);
  assert.equal((await internal.unsafe(crmSql,[user,internalSid]))[0].allowed,false);
  await assert.rejects(internal.unsafe('select * from auth.sessions'),{code:'42501'});
  await assert.rejects(session.unsafe(crmSql,[actor,internalSid]),{code:'3F000'});
  await admin`update auth.sessions set not_after=now()-interval '1 second' where id=${internalSid}`;
  assert.equal((await internal.unsafe(crmSql,[actor,internalSid]))[0].allowed,false);
  await admin`update auth.sessions set not_after=null where id=${internalSid}`;
  assert.equal((await internal.unsafe(crmSql,[actor,internalSid]))[0].allowed,true);
  await admin`delete from auth.sessions where id=${internalSid}`;
  assert.equal((await internal.unsafe(crmSql,[actor,internalSid]))[0].allowed,false);
  console.log('PASS: distinct CRM session query, cross-user denial, expiry and revocation without table privileges');
  console.log('PASS: all '+Object.keys(inventory).length+' fresh transport login roles have exact function-only privileges and no direct table grants');
  await verifyFreshSecurityRegression({admin,byRole,inventory});
  await verifyFreshSellerBrowser({admin,byRole,inventory});
  // Export only reviewed role names and function signatures, never credentials or fixture records.
  const dir='portal-ci-artifacts/v1-release';await mkdir(dir,{recursive:true});
  await writeFile(join(dir,'fresh-physical-evidence.json'),JSON.stringify({scope:'disposable CI only',commit:process.env.GITHUB_SHA,roles:Object.entries(inventory).map(([kind,spec])=>({kind,role:spec.role,functions:spec.queries.map(([sql])=>signature(sql))})),acceptance:['role-isolation','session-revocation','media-fixture','concurrent-bid','kill-switch','publication-pause','investor-to-crm','email-preference-no-delivery','seller-browser']},null,2)+'\n');
 }finally{
  await Promise.all([...connections,admin,authAdmin].map(c=>c.end({timeout:5})));
 }
});
