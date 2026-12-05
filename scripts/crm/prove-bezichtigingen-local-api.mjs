// Real REST + Storage proof, exclusively on a NEW disposable local stack.
// Never pass hosted credentials, --linked, production dump, or existing CRM lab.
import {execFileSync} from 'node:child_process';
import {readFileSync,realpathSync,existsSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID,randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const lab=realpathSync(process.argv[2]??'/nonexistent');
const project='bito-viewing-disposable';
const config=readFileSync(join(lab,'supabase/config.toml'),'utf8');
assert.match(config,/^project_id\s*=\s*"bito-viewing-disposable"\s*$/m);
assert.ok(!existsSync(join(lab,'supabase/.temp/project-ref')),'Refusing a linked project');
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('SUPABASE_')&&!['DOCKER_HOST','DOCKER_CONTEXT','PGHOST','PGPORT','PGPASSWORD','DATABASE_URL'].includes(k)));
function run(bin,args,options={}){
 try{return execFileSync(bin,args,{env,encoding:'utf8',timeout:30000,stdio:['pipe','pipe','pipe'],...options}).trim();}
 catch{throw Error('Local command failed: '+bin+' '+args[0]);}
}
const status=run('supabase',['status','-o','env'],{cwd:lab});
const get=k=>status.split(/\r?\n/).find(s=>s.startsWith(k+'='))?.slice(k.length+1).replace(/^"|"$/g,'');
const origin=get('API_URL'),anon=get('ANON_KEY'),admin=get('SERVICE_ROLE_KEY');
assert.equal(origin,'http://127.0.0.1:55421','Only the dedicated loopback gateway is allowed');
assert.ok([anon,admin].every(k=>typeof k==='string'&&/^[\w-]+\.[\w-]+\.[\w-]+$/.test(k))&&anon!==admin,'Expected separate local JWT keys');
const context=run('docker',['context','show']);
assert.ok(run('docker',['context','inspect',context,'--format','{{.Endpoints.docker.Host}}']).startsWith('unix:///'),'Local Docker only');
const docker=(args,options={})=>run('docker',['--context',context,...args],options);
const db='supabase_db_'+project, gateway='supabase_kong_'+project;
assert.equal(docker(['inspect','--type','container','--format','{{.Name}}',db]),'/'+db);
assert.equal(docker(['inspect','--type','container','--format','{{.State.Running}}',db]),'true');
assert.match(docker(['port',db,'5432/tcp']),/:55422(?:\n|$)/);
assert.equal(docker(['inspect','--type','container','--format','{{.Name}}',gateway]),'/'+gateway);
assert.match(docker(['port',gateway]),/:55421(?:\n|$)/);
const sql=input=>docker(['exec','-i',db,'psql','-X','-qAt','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{input});
assert.equal(sql("select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('object_pipeline','contact_moments','relaties','taken','bezichtigingen','proof_internal_users');"),'0','Fresh disposable schema required; do not rerun without resetting the lab.');
assert.equal(sql("select count(*) from storage.buckets where id='bito-bezichtigingen';"),'0','Fresh bucket required');
async function call(path,{key=anon,token=key,method='GET',body,contentType='application/json',prefer}={}){
 const url=new URL(path,origin);assert.equal(url.origin,origin);
 const headers={apikey:key,Authorization:'Bearer '+token,Accept:'application/json'};
 if(body!==undefined)headers['Content-Type']=contentType;
 if(prefer)headers.Prefer=prefer;
 return fetch(url,{method,headers,body:body===undefined?undefined:contentType==='application/json'?JSON.stringify(body):body,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
}
async function account(){
 const email='viewing-'+randomUUID()+'@example.invalid',password=randomBytes(24).toString('hex')+'Aa1!';
 const create=await call('/auth/v1/admin/users',{key:admin,method:'POST',body:{email,password,email_confirm:true}});
 assert.ok(create.ok,'Local account creation');
 const user=await create.json();assert.match(user.id,/^[0-9a-f-]{36}$/);
 const login=await call('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}});
 assert.ok(login.ok,'Local password grant');
 const grant=await login.json();assert.ok(grant.access_token);
 return {id:user.id,token:grant.access_token};
}
const internal=await account(),external=await account();
// Reuse the versioned SQL proof fixture, excluding fake auth roles/functions.
// Real Auth users and auth.uid() are provided by the local Supabase stack.
const fixture=readFileSync(join(root,'scripts/crm/test-bezichtigingen-v1.sql'),'utf8');
const start=fixture.indexOf('create function public.update_updated_at_column()');
const end=fixture.indexOf('\ncommit;',start);
assert.ok(start>0&&end>start,'Unexpected fixture format');
const baseline=fixture.slice(start,end);
sql("begin; create table public.proof_internal_users(user_id uuid primary key); revoke all on public.proof_internal_users from public,anon,authenticated; create function public.is_intern_gebruiker(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.proof_internal_users where user_id=p_id)$$; revoke all on function public.is_intern_gebruiker(uuid) from public,anon; grant execute on function public.is_intern_gebruiker(uuid) to authenticated,service_role; insert into public.proof_internal_users values ('"+internal.id+"'); "+baseline+" commit;");
sql(readFileSync(join(root,'supabase/migrations/20260821192500_pipeline_next_action_enum_comparison_fix.sql'),'utf8'));
sql("create trigger fixture_sync_pipeline after insert or update of volgende_actie,volgende_actie_omschrijving,volgende_actie_datum,pipeline_fase,soft_deleted_at,relatie_id,object_id on public.object_pipeline for each row execute function public.sync_pipeline_next_action_task();");
sql(readFileSync(join(root,'supabase/migration-drafts/bezichtigingsbegeleiding_v1.sql'),'utf8'));
sql(readFileSync(join(root,'supabase/migration-drafts/bezichtigingen_storage_v1.sql'),'utf8'));
sql("notify pgrst,'reload schema';");
const visit=randomUUID(),pipeline='20000000-0000-0000-0000-000000000001';
const row={id:visit,object_pipeline_id:pipeline,gepland_op:'2026-12-05T09:00:00Z',vastgoedtype:'transformatie'};
let created;
for(let i=0;i<10;i++){
 created=await call('/rest/v1/bezichtigingen',{token:internal.token,method:'POST',body:row,prefer:'return=representation'});
 if(created.ok)break;
 if(created.status!==404)break;
 await new Promise(r=>setTimeout(r,500));
}
assert.ok(created?.ok,'Authenticated REST insert');
assert.equal((await created.json())[0].id,visit);
const list=await call('/rest/v1/bezichtigingen?id=eq.'+visit,{token:external.token});
assert.ok(!list.ok||(await list.json()).length===0,'External read denied');
assert.ok(!(await call('/rest/v1/bezichtigingen',{token:external.token,method:'POST',body:{...row,id:randomUUID()}})).ok,'External insert denied');
const name=visit+'/'+randomUUID()+'.pdf',path='/storage/v1/object/bito-bezichtigingen/'+name;
const bytes=Buffer.from('%PDF-1.4\n% synthetic proof fixture\n%%EOF\n');
const upload=(name,token=internal.token,body=bytes,contentType='application/pdf')=>call('/storage/v1/object/bito-bezichtigingen/'+name,{token,method:'POST',body,contentType});
const download=token=>call('/storage/v1/object/authenticated/bito-bezichtigingen/'+name,{token});
assert.ok((await upload(name)).ok,'Internal upload');
const dl=await download(internal.token);assert.ok(dl.ok);assert.deepEqual(Buffer.from(await dl.arrayBuffer()),bytes,'Downloaded bytes match');
assert.ok(!(await download(external.token)).ok,'External file denied');
assert.ok(!(await download(anon)).ok,'Anonymous file denied');
assert.ok(!(await call('/storage/v1/object/public/bito-bezichtigingen/'+name)).ok,'Public URL denied');
assert.ok(!(await upload(visit+'/'+randomUUID()+'.pdf',external.token)).ok,'External upload denied');
assert.ok(!(await upload(visit+'/unsafe.html',internal.token,Buffer.from('<html>test</html>'),'text/html')).ok,'Unsafe name/type denied');
assert.ok(!(await upload(visit+'/'+randomUUID()+'.pdf',internal.token,Buffer.alloc(10*1024*1024+1))).ok,'Oversize denied');
const finish=await call('/rest/v1/bezichtigingen?id=eq.'+visit+'&revisie=eq.0',{token:internal.token,method:'PATCH',body:{status:'afgerond',vervolgactie:'Fictieve opvolging',vervolgdatum:'2026-12-09'},prefer:'return=representation'});
assert.ok(finish.ok,'Completion via actual REST API');
const finished=(await finish.json())[0];assert.equal(finished.status,'afgerond');assert.equal(finished.revisie,1);assert.ok(finished.contactmoment_id);
assert.equal(sql("select count(*) from public.contact_moments where system_key='bezichtiging:"+visit+"';"),'1');
assert.equal(sql("select count(*) from public.taken where source_id='"+pipeline+"' and titel='Fictieve opvolging';"),'1');
assert.ok(!(await upload(visit+'/'+randomUUID()+'.pdf')).ok,'Historical upload denied');
await call('/storage/v1/object/bito-bezichtigingen',{token:internal.token,method:'DELETE',body:{prefixes:[name]}});
assert.ok((await download(internal.token)).ok,'Historical deletion did not remove attachment');
console.log('PASS: local real Auth, REST, Storage upload/download, authorization, file limits, completion and canonical task. Dispose of the dedicated lab; no production requests.');
