import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import postgres from '../../portal-server/node_modules/postgres/src/index.js';
import {createCiSnapshotGc} from '../../portal-server/snapshot-gc.mjs';
import {createMediaSnapshotCapture} from '../../portal-server/media-snapshot-capture.mjs';
import {createBoundMediaSnapshotReader} from '../../portal-server/bound-media-snapshot.mjs';
import {createFreshMediaWorker,MEDIA_SOURCE_SQL,MEDIA_STORE_SQL} from '../../portal-server/fresh-media-worker.mjs';
import {createCiImagePreparer} from '../../portal-server/ci-image-preparer.mjs';
import {createCiMediaPreparer} from '../../portal-server/ci-media-preparer.mjs';

assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.GITHUB_HEAD_REF,'feat/investeerdersportal-fundering');
const statusFile=process.env.BITO_PROVIDER_CI_STATUS;
assert.ok(statusFile?.startsWith(process.env.RUNNER_TEMP+'/bito-connect-provider-'));
const info=JSON.parse(await readFile(statusFile,'utf8'));
const api=new URL(info.API_URL),dbUrl=new URL(info.DB_URL);
assert.equal(api.origin,'http://127.0.0.1:54321');
assert.equal(dbUrl.hostname,'127.0.0.1');assert.equal(dbUrl.port,'54322');
assert.equal(dbUrl.pathname,'/postgres');assert.equal(dbUrl.username,'postgres');
const publishable=info.PUBLISHABLE_KEY??info.ANON_KEY,secret=info.SECRET_KEY??info.SERVICE_ROLE_KEY;
assert.ok(typeof publishable==='string'&&publishable.length>30&&typeof secret==='string'&&secret.length>30&&publishable!==secret);
const auth={persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
const localFetch=(input,init)=>{
 const url=new URL(typeof input==='string'||input instanceof URL?input:input.url);
 if(url.origin!==api.origin)throw Error('Nonlocal provider request refused');
 return fetch(input,{...init,redirect:'error',signal:AbortSignal.timeout(10000),cache:'no-store'});
};
const client=key=>createClient(api.origin,key,{auth,global:{fetch:localFetch}});
const admin=client(secret),user=client(publishable),anonymous=client(publishable);
const db=postgres({host:dbUrl.hostname,port:Number(dbUrl.port),database:'postgres',username:'postgres',password:decodeURIComponent(dbUrl.password),ssl:false,max:1,prepare:false,connect_timeout:5,debug:false});
const loginPassword=randomBytes(32).toString('hex');
let restricted;
const ok=result=>{if(result.error)throw Error('Local provider operation failed: '+(result.error.code??result.error.status??result.error.name??'unknown'));return result.data;};
try{
 const [guard]=await db`select current_database() as db,to_regclass('auth.sessions') is not null as auth,to_regclass('storage.objects') is not null as storage,to_regnamespace('bito_portal_private') is null as isolated,to_regnamespace('bito_connect_auth') is null as clean`;
 assert.deepEqual({...guard},{db:'postgres',auth:true,storage:true,isolated:true,clean:true});
 assert.equal((await db`select count(*)::integer as n from auth.users`)[0].n,0,'Not a clean provider fixture');
 // Reuse the exact function definition already proven in the synthetic session rehearsal.
 const fixture=await readFile('docs/portal/tests/fresh-ci-auth-isolation.sql','utf8');
 const start=fixture.indexOf('create function bito_connect_auth.session_exists(');
 const end=fixture.indexOf('\nrevoke all on function bito_connect_auth.session_exists',start);
 assert.ok(start>=0&&end>start);
 const definition=fixture.slice(start,end);
 assert.match(definition,/^create function bito_connect_auth\.session_exists\(p_user uuid,p_session uuid\)/);
 assert.match(definition,/set search_path=''/);
 // Supabase's hosted-compatible pattern: the provider postgres role owns one
 // narrow private SECURITY DEFINER function; the application login gets only
 // EXECUTE, never access to Auth tables, membership in postgres or a superuser.
 // This is a local rehearsal of the supported provisioning pattern, not a
 // production grant or approval of the provider-owner tradeoff.
 const [owner]=await db`select current_user as name,rolsuper from pg_roles where rolname=current_user`;
 assert.deepEqual({...owner},{name:'postgres',rolsuper:false});
 await db.begin(async tx=>{
  await tx.unsafe('create schema bito_connect_auth; revoke all on schema bito_connect_auth from public,anon,authenticated,service_role;');
  await tx.unsafe(definition);
  await tx.unsafe("alter function bito_connect_auth.session_exists(uuid,uuid) security definer; revoke all on function bito_connect_auth.session_exists(uuid,uuid) from public,anon,authenticated,service_role;");
  await tx.unsafe("create role bito_ci_provider_session login noinherit nobypassrls nosuperuser nocreatedb nocreaterole password '"+loginPassword+"'; grant usage on schema bito_connect_auth to bito_ci_provider_session; grant execute on function bito_connect_auth.session_exists(uuid,uuid) to bito_ci_provider_session;");
 });
 const [gate]=await db`select pg_get_userbyid(p.proowner) as owner,p.prosecdef as definer,r.rolsuper as superuser,has_schema_privilege('bito_ci_provider_session','auth','USAGE') as direct_auth,has_schema_privilege('bito_ci_provider_session','bito_connect_auth','CREATE') as create_gate,pg_has_role('bito_ci_provider_session','postgres','MEMBER') as owner_member from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_roles r on r.oid=p.proowner where n.nspname='bito_connect_auth' and p.proname='session_exists'`;
 assert.deepEqual({...gate},{owner:'postgres',definer:true,superuser:false,direct_auth:false,create_gate:false,owner_member:false});
 console.log('PASS: narrow private Auth gate provisioned by ordinary provider postgres (local rehearsal only)');

 restricted=postgres({host:'127.0.0.1',port:54322,database:'postgres',username:'bito_ci_provider_session',password:loginPassword,ssl:false,max:1,prepare:false,connect_timeout:5,debug:false});
 const active=async (id,sid)=>(await restricted`select bito_connect_auth.session_exists(${id}::uuid,${sid}::uuid) as allowed`)[0].allowed;
 const email='connect-ci-'+randomUUID()+'@example.invalid',password=randomBytes(24).toString('hex')+'Aa1!';
 const created=ok(await admin.auth.admin.createUser({email,password,email_confirm:true})).user;
 assert.ok(created.id);
 const session=ok(await user.auth.signInWithPassword({email,password})).session;
 assert.ok(session?.access_token);
 const token=session.access_token;
 const claims=ok(await anonymous.auth.getClaims(token)).claims;
 const current=ok(await anonymous.auth.getUser(token)).user;
 assert.equal(claims.iss,api.origin+'/auth/v1');
 assert.equal(claims.aud,'authenticated');assert.equal(claims.role,'authenticated');
 assert.equal(claims.sub,created.id);assert.equal(current.id,created.id);
 assert.ok(current.email_confirmed_at);assert.ok(claims.session_id);
 assert.equal(await active(created.id,claims.session_id),true);
 assert.equal(await active(randomUUID(),claims.session_id),false);
 assert.equal(await active(created.id,randomUUID()),false);
 await assert.rejects(restricted.unsafe('select * from auth.sessions'),{code:'42501'});
 await assert.rejects(restricted.unsafe('select * from auth.users'),{code:'42501'});
 await assert.rejects(restricted.unsafe('set role postgres'),{code:'42501'});
 const [privileges]=await db`select has_function_privilege('anon',p.oid,'EXECUTE') as anon,has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated,has_function_privilege('service_role',p.oid,'EXECUTE') as service from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='bito_connect_auth' and p.proname='session_exists'`;
 assert.deepEqual({...privileges},{anon:false,authenticated:false,service:false});
 ok(await user.auth.signOut({scope:'local'}));
 assert.equal(await active(created.id,claims.session_id),false,'Provider sign-out did not remove the authoritative session');
 console.log('PASS: real local Supabase JWT claims, current verified user, restricted session query, cross-user denial and actual sign-out');

 // Actual private Storage API; no public policy and no signed URLs issued.
 // This does NOT prove a production immutable-version binding or content scanner.
 const bucket='connect-ci-private',path='synthetic/fixture.txt',bytes=Buffer.from('Connect local provider test only\n');
 ok(await admin.storage.createBucket(bucket,{public:false,fileSizeLimit:1024}));
 const store=admin.storage.from(bucket);
 ok(await store.upload(path,bytes,{contentType:'text/plain',upsert:false}));
 const blob=ok(await store.download(path));
 assert.equal(createHash('sha256').update(Buffer.from(await blob.arrayBuffer())).digest('hex'),createHash('sha256').update(bytes).digest('hex'));
 assert.ok((await store.upload(path,Buffer.from('replacement'),{contentType:'text/plain',upsert:false})).error);
 assert.ok((await anonymous.storage.from(bucket).download(path)).error);
 const loggedIn=ok(await user.auth.signInWithPassword({email,password})).session;
 assert.ok(loggedIn?.access_token);
 assert.ok((await user.storage.from(bucket).download(path)).error);
 assert.ok((await user.storage.from(bucket).upload('synthetic/unauthorized.txt',bytes)).error);
 assert.equal((await localFetch(store.getPublicUrl(path).data.publicUrl)).ok,false);
 console.log('PASS: real local private Storage, exact digest, no-overwrite upload and anonymous/authenticated denial');
 // Actual provider bytes, pinned independent test manifest and real media
 // orchestration. This manifest and validator are synthetic ONLY.
 const snapshotBucket='bito-connect-ci-snapshots',objectId=randomUUID(),snapshotId=randomUUID(),sourceId=randomUUID(),publicationId=randomUUID();
 const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aY1sAAAAASUVORK5CYII=','base64');
 const descriptor=Object.freeze({path:objectId+'/fotos/fixture.png',kind:'foto',bytes:image.length,sourceVersion:'2026-01-01T00:00:00.000Z'});
 const sha256=createHash('sha256').update(image).digest('hex');
 const binding=Object.freeze({sourcePath:descriptor.path,sourceKind:descriptor.kind,sourceBytes:descriptor.bytes,sourceVersion:descriptor.sourceVersion,sha256,snapshotId});
 const snapshotPath='snapshots/'+objectId+'/'+snapshotId+'/'+sha256;
 ok(await admin.storage.createBucket(snapshotBucket,{public:false,fileSizeLimit:1024}));
 const snapshots=admin.storage.from(snapshotBucket);
 ok(await snapshots.upload(snapshotPath,image,{contentType:'image/png',upsert:false}));
 const reader=createBoundMediaSnapshotReader({storage:admin.storage,bucket:snapshotBucket,resolveBinding:async()=>binding});
 assert.deepEqual((await reader(descriptor)).bytes,image);
 const calls=[];
 const worker=createFreshMediaWorker({db:{async query(sql,values){calls.push(sql);if(sql===MEDIA_SOURCE_SQL)return {rows:[{result:descriptor}]};assert.equal(sql,MEDIA_STORE_SQL);assert.deepEqual(values[7],image);return {rows:[{result:sourceId}]};}},readImmutable:reader,validateAndPrepare:async x=>{assert.equal(x.sha256,sha256);assert.deepEqual(x.bytes,image);return {validated:true,sourceSha256:sha256,mime:'image/png',bytes:x.bytes};}});
 const command={actor:created.id,objectId,publicationId,revision:0,source:'foto',sourceId};
 assert.equal(await worker(command),sourceId);assert.deepEqual(calls,[MEDIA_SOURCE_SQL,MEDIA_STORE_SQL]);
 for(const patch of [{sourceVersion:'2026-01-02T00:00:00.000Z'},{path:randomUUID()+'/fotos/fixture.png'},{bytes:image.length+1},{kind:'document'}])await assert.rejects(reader({...descriptor,...patch}));
 assert.ok((await anonymous.storage.from(snapshotBucket).download(snapshotPath)).error);
 assert.ok((await user.storage.from(snapshotBucket).download(snapshotPath)).error);
 assert.ok((await snapshots.upload(snapshotPath,image,{contentType:'image/png',upsert:false})).error);
 // Even a privileged overwrite at the same path must not be accepted.
 const tampered=Buffer.from(image);tampered[tampered.length-1]^=1;
 ok(await snapshots.update(snapshotPath,tampered,{contentType:'image/png',upsert:true}));
 await assert.rejects(reader(descriptor),/digest mismatch/);
 calls.length=0;await assert.rejects(worker(command),/digest mismatch/);assert.deepEqual(calls,[MEDIA_SOURCE_SQL]);
 ok(await snapshots.remove([snapshotPath]));await assert.rejects(reader(descriptor),/unavailable/);
 ok(await admin.storage.deleteBucket(snapshotBucket));
 console.log('PASS: actual private provider snapshot bound to prior descriptor and digest; overwrite, cross-source and deletion fail closed; no scanner certification');
 // Second real Storage rehearsal: independently bound PNG with metadata,
 // actual decoder/re-encoding instead of the earlier synthetic validator.
 const original=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAMCAIAAADkharWAAAAIXRFWHRDb21tZW50AFNZTlRIRVRJQyBNRVRBREFUQSBDQU5BUlnDH8M/AAAAF0lEQVR4nGOUC6hgIAUwkaR6VMMI0gAALBwA/msotgwAAAAASUVORK5CYII=','base64');
 const imageBucket='bito-connect-ci-image-preparation',imageSnapshotId=randomUUID();
 const imageDescriptor=Object.freeze({path:objectId+'/fotos/metadata-fixture.png',kind:'foto',bytes:original.length,sourceVersion:'2026-01-02T00:00:00.000Z'});
 const imageDigest=createHash('sha256').update(original).digest('hex');
 const imageBinding=Object.freeze({sourcePath:imageDescriptor.path,sourceKind:imageDescriptor.kind,sourceBytes:imageDescriptor.bytes,sourceVersion:imageDescriptor.sourceVersion,sha256:imageDigest,snapshotId:imageSnapshotId});
 const imageKey='snapshots/'+objectId+'/'+imageSnapshotId+'/'+imageDigest;
 ok(await admin.storage.createBucket(imageBucket,{public:false,fileSizeLimit:1024}));
 const imageStore=admin.storage.from(imageBucket);
 ok(await imageStore.upload(imageKey,original,{contentType:'image/png',upsert:false}));
 const imageReader=createBoundMediaSnapshotReader({storage:admin.storage,bucket:imageBucket,resolveBinding:async()=>imageBinding});
 const prepare=createCiImagePreparer();
 let prepared;
 const actualWorker=createFreshMediaWorker({db:{async query(sql,values){
  if(sql===MEDIA_SOURCE_SQL)return {rows:[{result:imageDescriptor}]};
  assert.equal(sql,MEDIA_STORE_SQL);assert.equal(values[6],'image/jpeg');assert.deepEqual(JSON.parse(values[5]),imageDescriptor);
  prepared=Buffer.from(values[7]);return {rows:[{result:sourceId}]};
 }},readImmutable:imageReader,validateAndPrepare:prepare});
 assert.equal(await actualWorker(command),sourceId);
 assert.ok(prepared.subarray(0,3).equals(Buffer.from('ffd8ff','hex')));
 assert.ok(!prepared.includes(Buffer.from('SYNTHETIC METADATA CANARY'))&&!prepared.equals(original));
 await assert.rejects(prepare({source:'document',kind:'document',bytes:original,sha256:imageDigest}),/rejected/);
 await assert.rejects(prepare({source:'foto',kind:'foto',bytes:original,sha256:'0'.repeat(64)}),/rejected/);
 ok(await imageStore.remove([imageKey]));ok(await admin.storage.deleteBucket(imageBucket));
 console.log('PASS: actual private provider bytes through bounded image decoder and media worker; metadata discarded; PDF not approved');
 // A generated one-page PDF with an inert metadata canary, no real data.
 const stream='0.1 0.3 0.7 rg 30 30 120 80 re f\n';
 const pdfObjects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 240 160] /Resources << >> /Contents 4 0 R >>','<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'endstream','<< /Title (SYNTHETIC PRIVATE PDF TITLE) >>'];
 let pdfText='%PDF-1.4\n';const offsets=[];
 for(const [i,obj] of pdfObjects.entries()){offsets.push(Buffer.byteLength(pdfText));pdfText+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';}
 const xref=Buffer.byteLength(pdfText);
 pdfText+='xref\n0 6\n0000000000 65535 f \n'+offsets.map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R /Info 5 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
 const pdfBytes=Buffer.from(pdfText),pdfDigest=createHash('sha256').update(pdfBytes).digest('hex'),pdfSnapshotId=randomUUID();
 const pdfBucket='bito-connect-ci-pdf-preparation';
 const pdfDescriptor=Object.freeze({path:objectId+'/documenten/fixture.pdf',kind:'document',bytes:pdfBytes.length,sourceVersion:'2026-01-03T00:00:00.000Z'});
 const pdfBinding=Object.freeze({sourcePath:pdfDescriptor.path,sourceKind:pdfDescriptor.kind,sourceBytes:pdfDescriptor.bytes,sourceVersion:pdfDescriptor.sourceVersion,sha256:pdfDigest,snapshotId:pdfSnapshotId});
 const pdfKey='snapshots/'+objectId+'/'+pdfSnapshotId+'/'+pdfDigest;
 ok(await admin.storage.createBucket(pdfBucket,{public:false,fileSizeLimit:8192}));
 const pdfStore=admin.storage.from(pdfBucket);
 ok(await pdfStore.upload(pdfKey,pdfBytes,{contentType:'application/pdf',upsert:false}));
 const pdfReader=createBoundMediaSnapshotReader({storage:admin.storage,bucket:pdfBucket,resolveBinding:async()=>pdfBinding});
 let pdfPrepared;const pdfCalls=[];
 const pdfWorker=createFreshMediaWorker({db:{async query(sql,values){
  pdfCalls.push(sql);if(sql===MEDIA_SOURCE_SQL)return {rows:[{result:pdfDescriptor}]};
  assert.equal(sql,MEDIA_STORE_SQL);assert.equal(values[6],'application/pdf');assert.deepEqual(JSON.parse(values[5]),pdfDescriptor);
  pdfPrepared=Buffer.from(values[7]);return {rows:[{result:sourceId}]};
 }},readImmutable:pdfReader,validateAndPrepare:createCiMediaPreparer()});
 assert.equal(await pdfWorker({...command,source:'document'}),sourceId);
 assert.deepEqual(pdfCalls,[MEDIA_SOURCE_SQL,MEDIA_STORE_SQL]);
 assert.equal(pdfPrepared.subarray(0,5).toString(),'%PDF-');assert.ok(!pdfPrepared.includes(Buffer.from('SYNTHETIC PRIVATE PDF TITLE'))&&!pdfPrepared.equals(pdfBytes));
 assert.ok((await user.storage.from(pdfBucket).download(pdfKey)).error);
 ok(await pdfStore.remove([pdfKey]));pdfCalls.length=0;await assert.rejects(pdfWorker({...command,source:'document'}));assert.deepEqual(pdfCalls,[MEDIA_SOURCE_SQL]);
 ok(await admin.storage.deleteBucket(pdfBucket));
 console.log('PASS: actual private provider PDF bytes through visual derivative and media worker; original metadata omitted; deletion fails closed');
 // Durable registry rehearsal: separate owner-written intake and restricted capture identity.
 await db.unsafe(await readFile('docs/portal/tests/local-provider-media-registry.sql','utf8'));
 const registryPassword=randomBytes(32).toString('hex');
 await db.unsafe("create role bito_ci_media_capture login noinherit nobypassrls nosuperuser nocreatedb nocreaterole password '"+registryPassword+"'; grant usage on schema bito_ci_media_registry to bito_ci_media_capture; grant execute on function bito_ci_media_registry.resolve(uuid,text,uuid,text),bito_ci_media_registry.register(uuid,text,uuid,text,uuid,jsonb),bito_ci_media_registry.binding(jsonb) to bito_ci_media_capture;");
 const registry=postgres({host:'127.0.0.1',port:54322,database:'postgres',username:'bito_ci_media_capture',password:registryPassword,ssl:false,max:3,prepare:false,connect_timeout:5,debug:false});
 try {
  const registryBucket='bito-connect-ci-durable-registry',intakeId=randomUUID(),registrySourceId=randomUUID();
  const identity={objectId,source:'foto',sourceId:registrySourceId,sourceVersion:imageDescriptor.sourceVersion};
  const resolve=async x=>(await registry`select bito_ci_media_registry.resolve(${x.objectId}::uuid,${x.source},${x.sourceId}::uuid,${x.sourceVersion}) as result`)[0].result;
  const register=async x=>(await registry`select bito_ci_media_registry.register(${x.objectId}::uuid,${x.source},${x.sourceId}::uuid,${x.sourceVersion},${x.intakeId}::uuid,${registry.json(x.binding)}::jsonb) as result`)[0].result;
  const lookup=async x=>(await registry`select bito_ci_media_registry.binding(${registry.json(x)}::jsonb) as result`)[0].result;
  await assert.rejects(registry.unsafe('select * from bito_ci_media_registry.intake'),{code:'42501'});
  await assert.rejects(registry.unsafe('update bito_ci_media_registry.intake set active=true'),{code:'42501'});
  await assert.rejects(registry.unsafe('set role postgres'),{code:'42501'});
  const [rights]=await db`select has_schema_privilege('authenticated','bito_ci_media_registry','USAGE') as authenticated,has_schema_privilege('anon','bito_ci_media_registry','USAGE') as anon,has_schema_privilege('service_role','bito_ci_media_registry','USAGE') as service`;
  assert.deepEqual({...rights},{authenticated:false,anon:false,service:false});
  assert.equal(await resolve(identity),null);
  await db`insert into bito_ci_media_registry.intake(intake_id,object_id,source,source_id,source_version,path,kind,bytes,digest) values(${intakeId}::uuid,${objectId}::uuid,'foto',${registrySourceId}::uuid,${imageDescriptor.sourceVersion},${imageDescriptor.path},'foto',${original.length},${imageDigest})`;
  ok(await admin.storage.createBucket(registryBucket,{public:false,fileSizeLimit:8192}));
  const capture=createMediaSnapshotCapture({storage:admin.storage,bucket:registryBucket,resolveIntake:resolve,readOriginal:async()=>Buffer.from(original),register});
  const result=await Promise.all([capture(identity),capture(identity)]);
  assert.deepEqual(result[0],result[1]);
  assert.equal((await db`select count(*)::integer as n from bito_ci_media_registry.snapshots`)[0].n,1);
  const durableReader=createBoundMediaSnapshotReader({storage:admin.storage,bucket:registryBucket,resolveBinding:lookup});
  assert.deepEqual((await durableReader(imageDescriptor)).bytes,original);
  await assert.rejects(register({...identity,intakeId,binding:{...result[0],sha256:'0'.repeat(64)}}),{code:'42501'});
  await assert.rejects(capture({...identity,objectId:randomUUID()}),/No trusted intake/);
  const key='snapshots/'+objectId+'/'+result[0].snapshotId+'/'+result[0].sha256;
  assert.ok((await user.storage.from(registryBucket).download(key)).error);
  // GC rehearsal with synthetic aged inventory timestamps (no provider clock changes).
  // Deliberately mislabel the registered key as unprotected: the SQL claim
  // must still refuse it, rather than trusting the inventory flag.
  const gcPassword=randomBytes(32).toString('hex');
  await db.unsafe("create role bito_ci_media_gc login noinherit nobypassrls nosuperuser nocreatedb nocreaterole password '"+gcPassword+"'; grant usage on schema bito_ci_media_registry to bito_ci_media_gc; grant execute on function bito_ci_media_registry.gc_claim(uuid,uuid,text,timestamptz),bito_ci_media_registry.gc_complete(uuid,uuid,text) to bito_ci_media_gc;");
  const gcDb=postgres({host:'127.0.0.1',port:54322,database:'postgres',username:'bito_ci_media_gc',password:gcPassword,ssl:false,max:1,prepare:false,connect_timeout:5,debug:false});
  try {
   const orphanId=randomUUID(),orphanKey='snapshots/'+objectId+'/'+orphanId+'/'+imageDigest;
   const aged=new Date(Date.now()-48*60*60*1000).toISOString();
   const fresh=new Date().toISOString();
   const recentId=randomUUID(),recentKey='snapshots/'+objectId+'/'+recentId+'/'+imageDigest;
   const localStore=admin.storage.from(registryBucket);
   ok(await localStore.upload(orphanKey,original,{contentType:'application/octet-stream',upsert:false}));
   ok(await localStore.upload(recentKey,original,{contentType:'application/octet-stream',upsert:false}));
   for(const [id,createdAt] of [[result[0].snapshotId,aged],[orphanId,aged],[recentId,fresh]])await db`insert into bito_ci_media_registry.gc_inventory(snapshot_id,object_id,digest,created_at) values(${id}::uuid,${objectId}::uuid,${imageDigest},${createdAt}::timestamptz)`;
   const claim=async x=>(await gcDb`select bito_ci_media_registry.gc_claim(${x.objectId}::uuid,${x.snapshotId}::uuid,${x.sha256},${x.createdAt}::timestamptz) as result`)[0].result;
   const complete=async x=>assert.equal((await gcDb`select bito_ci_media_registry.gc_complete(${x.objectId}::uuid,${x.snapshotId}::uuid,${x.sha256}) as result`)[0].result,true);
   const candidate={objectId,snapshotId:orphanId,sha256:imageDigest,createdAt:aged};
   await assert.rejects(registry`select bito_ci_media_registry.gc_claim(${objectId}::uuid,${orphanId}::uuid,${imageDigest},${aged}::timestamptz)`,{code:'42501'});
   await assert.rejects(gcDb.unsafe('select * from bito_ci_media_registry.intake'),{code:'42501'});
   await assert.rejects(gcDb`select bito_ci_media_registry.resolve(${objectId}::uuid,'foto',${registrySourceId}::uuid,${identity.sourceVersion})`,{code:'42501'});
   assert.equal(await claim({...candidate,objectId:randomUUID()}),false);
   assert.equal(await claim({...candidate,snapshotId:recentId,createdAt:fresh}),false);
   const gc=createCiSnapshotGc({storage:admin.storage,bucket:registryBucket,claim,complete});
   const inventory=[{key,createdAt:aged,protected:false},{key:orphanKey,createdAt:aged,protected:false},{key:recentKey,createdAt:fresh,protected:false}];
   assert.equal((await gc({inventory})).candidates.length,2);
   assert.ok(!(await localStore.download(orphanKey)).error);
   const cleaned=await gc({inventory,execute:true});
   assert.deepEqual(cleaned.deleted,[orphanKey]);assert.deepEqual(cleaned.skipped,[key]);
   assert.ok((await localStore.download(orphanKey)).error);
   assert.ok(!(await localStore.download(key)).error);
   assert.ok(!(await localStore.download(recentKey)).error);
   assert.equal(await claim(candidate),false);
   await assert.rejects(register({...identity,intakeId,binding:{...result[0],snapshotId:orphanId}}),{code:'42501',message:/snapshot fenced/});
   assert.equal((await db`select deleted_at is not null as done from bito_ci_media_registry.gc_inventory where snapshot_id=${orphanId}::uuid`)[0].done,true);
   console.log('PASS: actual local Storage orphan deletion, dry run, separate GC role, recent and registered object protection, permanent fence');
  } finally {await gcDb.end({timeout:5});}
  // A withdrawal between read and registration must deny the final commit,
  // even when a previous snapshot exists for the same intake.
  const withdrawn=createMediaSnapshotCapture({storage:admin.storage,bucket:registryBucket,resolveIntake:resolve,readOriginal:async()=>{
   await db`update bito_ci_media_registry.intake set active=false where intake_id=${intakeId}::uuid`;
   return Buffer.from(original);
  },register});
  await assert.rejects(withdrawn(identity),{code:'42501'});
  await assert.rejects(durableReader(imageDescriptor),/No matching trusted source binding/);
  assert.equal(await resolve(identity),null);
  console.log('PASS: durable private SQL registry with restricted capture login, actual Storage, atomic replay and withdrawal denial');
 } finally {await registry.end({timeout:5});}
 await mkdir('portal-ci-artifacts/provider',{recursive:true});
 await writeFile('portal-ci-artifacts/provider/local-provider-evidence.json',JSON.stringify({scope:'disposable local Supabase CLI; not hosted acceptance',commit:process.env.GITHUB_SHA,auth:'passed',storage:'passed',sessionFunction:'same definition as synthetic fixture',provisioning:'ordinary provider postgres private definer; hosted deployment and owner review unproven',emailConfirmation:'admin-created confirmed test account; no mail flow tested',snapshotBinding:'passed against actual local Storage, synthetic trusted manifest and validator',imageNormalization:'passed with actual decoder on synthetic private Storage fixture; no production scanner or sandbox approval',pdfVisualDerivative:'passed in disposable provider with synthetic document; not a legal original, searchable PDF, scale-certified drawing or production scanner',durableRegistry:'private SQL fixture, real Storage, restricted login, concurrency and withdrawal; production intake not connected',snapshotGc:'CI-only dry run and explicit fenced orphan deletion with synthetic aged inventory; no production removal',productionImmutableBinding:false,productionApproved:false},null,2)+'\n');
}finally{
 await Promise.allSettled([restricted?.end({timeout:5}),db.end({timeout:5})]);
}
