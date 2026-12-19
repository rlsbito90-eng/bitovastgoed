import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSupabaseSessionVerifier} from './session-verifier.mjs';
import {createClosedTransactionServer} from './closed-server.mjs';
const actor='10000000-0000-4000-8000-000000000001',sid='10000000-0000-4000-8000-000000000002',other='10000000-0000-4000-8000-000000000003';
const projectRef='tqucssmedyqkfuepyswa',supabaseUrl='https://'+projectRef+'.supabase.co';
const publishableKey='sb_publishable_test_key_only_fixture';
const claims={sub:actor,session_id:sid,iss:supabaseUrl+'/auth/v1',aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600};
const encode=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
const token=(c=claims)=>encode({alg:'fixture'})+'.'+encode(c)+'.fixture';
function make({authError=null,user={id:actor},roles=[{role:'admin'}],present=true,roleError=null}={}){
 const steps=[];const verify=createSupabaseSessionVerifier({projectRef,supabaseUrl,publishableKey,
  createClient:(url,key,opts)=>{steps.push(['client',url,key,opts.auth,opts.global.headers]);return {auth:{getUser:async jwt=>{steps.push(['auth',jwt]);return {data:{user},error:authError};}},from:table=>({select:fields=>({eq:async(k,v)=>{steps.push(['role',table,fields,k,v]);return {data:roles,error:roleError};}})})};},
  sessionPresent:async(a,s)=>{steps.push(['session',a,s]);return present;}
 });return {verify,steps};
}
test('provider validation, live session check and user-scoped current role, in order',async()=>{
 const {verify,steps}=make();const jwt=token();assert.deepEqual(await verify(jwt),{actorId:actor,crmAccess:true,isAdmin:true});
 assert.deepEqual(steps.map(s=>s[0]),['client','auth','session','role']);assert.equal(steps[0][4].Authorization,'Bearer '+jwt);assert.equal(steps[0][3].persistSession,false);
 assert.deepEqual(steps[2],['session',actor,sid]);assert.deepEqual(steps[3],['role','user_roles','role','user_id',actor]);
});
test('no authorization from forged claims if provider rejects',async()=>{
 const {verify,steps}=make({authError:{status:401}});assert.equal(await verify(token()),null);assert.deepEqual(steps.map(s=>s[0]),['client','auth']);
});
test('mismatched provider identity/project, expired or anonymous token denied',async()=>{
 for(const c of [{...claims,sub:other},{...claims,iss:'https://other.invalid/auth/v1'},{...claims,exp:1},{...claims,is_anonymous:true},{...claims,role:'service_role'},{...claims,session_id:null}]){
  const {verify,steps}=make();assert.equal(await verify(token(c)),null);assert.equal(steps.length,2);
 }
});
test('sign-out/removal or missing session refuses roles',async()=>{
 const {verify,steps}=make({present:false});assert.equal(await verify(token()),null);assert.equal(steps.length,3);
});
test('JWT metadata cannot supply fresh admin role',async()=>{
 const {verify}=make({roles:[{role:'medewerker'}]});assert.deepEqual(await verify(token({...claims,user_metadata:{role:'admin'},app_metadata:{role:'admin'}})),{actorId:actor,crmAccess:true,isAdmin:false});
 const denied=make({roles:[]});assert.deepEqual(await denied.verify(token()),{actorId:actor,crmAccess:false,isAdmin:false});
});
test('invalid project target or secret key rejected',()=>{
 for(const opts of [{projectRef:'other',supabaseUrl:'https://other.supabase.co',publishableKey},{projectRef,supabaseUrl:'https://other.invalid',publishableKey},{projectRef,supabaseUrl,publishableKey:'sb_secret_fixture'}])assert.throws(()=>createSupabaseSessionVerifier({...opts,createClient:()=>{},sessionPresent:()=>{}}),/configuration/);
});
test('identity outage fails closed',async()=>{
 const {verify}=make({roleError:{message:'private data'}});await assert.rejects(verify(token()),/CRM role verification unavailable/);
});
test('closed composition factory is disabled without configuration',async()=>{
 const server=createClosedTransactionServer();assert.equal((await server(new Request('https://crm.invalid/api/crm/transacties/v1/list'))).status,503);
});
