import test from 'node:test';
import assert from 'node:assert/strict';
import {makeV3ConnectionPort,validateV3ConnectionConfig,V3_REF,V3_HOST} from './v3-staging-connections.mjs';
const a='de000000-0000-4000-8000-000000009951',s='de000000-0000-4000-8000-000000009953';
const seller='select bito_v3_session_review.seller_session_exists($1::uuid,$2::uuid) as allowed';
const admin='select bito_v3_session_review.admin_session_exists($1::uuid,$2::uuid) as allowed';
const business='select seller_v3_review.read_dashboard($1::text,$2::uuid,$3::text) as result';
function fixture({kind='seller',gate=false,session=[{allowed:true}],wrongLogin=false,wrongRole=false}={}){
 const calls=[];let transactions=0;
 const begin=async fn=>{transactions++;let switched=false;return fn({async unsafe(sql,values){
  calls.push({sql,values});
  if(sql.startsWith('select current_user'))return [{current_role:switched?(wrongRole?'postgres':'bito_v3_'+kind+'_exec'):'bito_v3_'+kind+'_login',login_role:wrongLogin?'postgres':'bito_v3_'+kind+'_login',db:'postgres'}];
  if(sql.startsWith('set local role ')){switched=true;return [];}
  if(sql.includes('runtime_connection_check'))return [{allowed:gate}];
  if(sql===seller||sql===admin)return session;
  if(sql===business)return [{result:{items:[]}}];
  return [];
 }});};
 return {calls,begin,get transactions(){return transactions}};
}
test('session is checked independently of sealed business runtime',async()=>{const f=fixture();const p=makeV3ConnectionPort('seller',f.begin);assert.deepEqual(await p.query(seller,[a,s]),{rows:[{allowed:true}]});assert.equal(f.calls.at(-1).sql,seller);assert.ok(!f.calls.some(c=>c.sql.includes('runtime_connection_check')));assert.deepEqual(await p.probeConnection(),{runtimeOpen:false});await assert.rejects(p.query(business,['https://'+V3_REF+'.supabase.co/auth/v1',a,'test@example.invalid']));assert.ok(!f.calls.some(c=>c.sql===business));});
test('admin session route stays role-specific',async()=>{const f=fixture({kind:'admin'});const p=makeV3ConnectionPort('admin',f.begin);assert.deepEqual(await p.query(admin,[a,s]),{rows:[{allowed:true}]});await assert.rejects(p.query(seller,[a,s]));assert.equal(f.transactions,1);});
for(const [kind,sql] of [['seller',admin],['scan',seller],['transfer',admin]])test('cross-role session denied '+kind,async()=>{const f=fixture({kind});await assert.rejects(makeV3ConnectionPort(kind,f.begin).query(sql,[a,s]));assert.equal(f.transactions,0);});
for(const opts of [{wrongLogin:true},{wrongRole:true}])test('incorrect SQL role denied '+JSON.stringify(opts),async()=>{const f=fixture(opts);await assert.rejects(makeV3ConnectionPort('seller',f.begin).query(seller,[a,s]));assert.ok(!f.calls.some(c=>c.sql===seller));});
for(const session of [[],[{allowed:'true'}],[{allowed:true,extra:1}],[{allowed:true},{allowed:false}]])test('malformed response denied '+JSON.stringify(session),async()=>{const f=fixture({session});await assert.rejects(makeV3ConnectionPort('seller',f.begin).query(seller,[a,s]));});
test('invalid uuid and generic query rejected before connection',async()=>{const f=fixture();const p=makeV3ConnectionPort('seller',f.begin);await assert.rejects(p.query(seller,['invalid',s]));await assert.rejects(p.query('select * from auth.users',[]));assert.equal(f.transactions,0);});
test('nonstaging and untrusted TLS configuration rejected',()=>{for(const cfg of [{},{environment:'production',projectRef:V3_REF,host:V3_HOST,port:5432,database:'postgres',ca:'invalid',passwords:{}},{environment:'staging',projectRef:V3_REF,host:V3_HOST,port:5432,database:'postgres',ca:'invalid',passwords:{}}])assert.throws(()=>validateV3ConnectionConfig(cfg));});
