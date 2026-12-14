import test from 'node:test';
import assert from 'node:assert/strict';
import {assertV3Query,createV3StagingPort} from './v3-staging-ports.mjs';
const cfg={environment:'staging',projectRef:'omdxaxicsolspjzbsjfb',loginRole:'bito_v3_seller_login'};
const uid='00000000-0000-4000-8000-000000000001';
const query='select seller_v3_review.read_dashboard($1::text,$2::uuid,$3::text) as result';
const args=['https://example.invalid',uid,'test@example.invalid'];
function fixture({login=cfg.loginRole,role='bito_v3_seller_exec',gate=true,missing=false}={}){
 const calls=[];let switched=false;
 return {calls,begin:async fn=>fn({async unsafe(sql){
  calls.push(sql);
  if(sql.startsWith('select current_user'))return [{current_role:switched?role:login,login_role:login,db:'postgres'}];
  if(sql.startsWith('set local role ')){switched=true;return [];}
  if(sql.includes('runtime_connection_check')){if(missing)throw Error('Missing gate');return [{allowed:gate}];}
  if(sql===query)return [{result:{items:[]}}];return [];
 }})};
}
test('exact authorized query follows role and runtime checks',async()=>{const f=fixture();assert.deepEqual(await createV3StagingPort('seller',cfg,f.begin).query(query,args),{rows:[{result:{items:[]}}]});assert.equal(f.calls.at(-1),query);});
for(const opts of [{gate:false},{missing:true},{login:'postgres'},{role:'bito_v3_admin_exec'}])test('denial '+JSON.stringify(opts),async()=>{const f=fixture(opts);await assert.rejects(createV3StagingPort('seller',cfg,f.begin).query(query,args));assert.ok(!f.calls.includes(query));});
test('wrong role and unlisted SQL denied before transaction',async()=>{const f=fixture();await assert.rejects(createV3StagingPort('seller',cfg,f.begin).query('select seller_v3_review.admin_state($1::uuid) as result',[uid]));assert.equal(f.calls.length,0);});
test('production target rejected',()=>assert.throws(()=>createV3StagingPort('seller',{...cfg,projectRef:'vyjocdlwfxrblusfngfq'},fixture().begin)));
for(const values of [['x',null,'a'],['x','invalid','a'],['x',uid,'a'.repeat(65537)]])test('invalid parameter denied',()=>assert.throws(()=>assertV3Query('seller',query,values)));

test('session statement is bound to the exact execution kind',()=>{
 const seller='select bito_v3_session_review.seller_session_exists($1::uuid,$2::uuid) as allowed';
 const admin='select bito_v3_session_review.admin_session_exists($1::uuid,$2::uuid) as allowed';
 const generic='select bito_v3_session_review.session_exists($1::text,$2::text,$3::uuid,$4::uuid) as allowed';
 const pair=[uid,uid];
 assert.doesNotThrow(()=>assertV3Query('seller',seller,pair));
 assert.doesNotThrow(()=>assertV3Query('admin',admin,pair));
 for(const k of ['seller','admin','scan','transfer']){
  if(k!=='seller')assert.throws(()=>assertV3Query(k,seller,pair));
  if(k!=='admin')assert.throws(()=>assertV3Query(k,admin,pair));
  assert.throws(()=>assertV3Query(k,generic,['seller','https://example.invalid',uid,uid]));
 }
});
