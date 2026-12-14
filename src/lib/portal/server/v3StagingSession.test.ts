// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakV3StagingSessionCheck,maakV3StagingIdentityVerifiers,V3_STAGING_ISSUER,V3_STAGING_SESSION_SQL} from './v3StagingSession';
const user='de000000-0000-4000-8000-000000009951',session='de000000-0000-4000-8000-000000009953';
describe('V3 staging session port',()=>{
 it('passes immutable seller kind and exact staging identity',async()=>{
  const query=vi.fn(async()=>({rows:[{allowed:true}]}));
  expect(await maakV3StagingSessionCheck('seller',{query})(V3_STAGING_ISSUER,user,session)).toBe(true);
  expect(query).toHaveBeenCalledWith(V3_STAGING_SESSION_SQL,['seller',V3_STAGING_ISSUER,user,session]);
 });
 it('binds admin independently of caller identity',async()=>{
  const query=vi.fn(async()=>({rows:[{allowed:true}]}));
  expect(await maakV3StagingSessionCheck('admin',{query})(V3_STAGING_ISSUER,user,session)).toBe(true);
  expect(query).toHaveBeenCalledWith(V3_STAGING_SESSION_SQL,['admin',V3_STAGING_ISSUER,user,session]);
 });
 it('rejects other issuer and malformed identifiers before SQL',async()=>{
  const query=vi.fn(async()=>({rows:[{allowed:true}]})),check=maakV3StagingSessionCheck('seller',{query});
  expect(await check('https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1',user,session)).toBe(false);
  expect(await check(V3_STAGING_ISSUER,'invalid',session)).toBe(false);
  expect(await check(V3_STAGING_ISSUER,user,'invalid')).toBe(false);
  expect(query).not.toHaveBeenCalled();
 });
 for(const rows of [[],[{allowed:false}],[{allowed:'true'}],[{allowed:true,extra:true}],[{allowed:true},{allowed:true}],[null]]){
  it('fails closed for '+JSON.stringify(rows),async()=>expect(await maakV3StagingSessionCheck('seller',{query:async()=>({rows})})(V3_STAGING_ISSUER,user,session)).toBe(false));
 }
 it('fails closed on database error',async()=>expect(await maakV3StagingSessionCheck('seller',{query:async()=>{throw Error('offline')}})(V3_STAGING_ISSUER,user,session)).toBe(false));
 it('rejects shared ports or non-staging target before provider construction',()=>{
  const db={query:async()=>({rows:[]})};
  expect(()=>maakV3StagingIdentityVerifiers({projectRef:'omdxaxicsolspjzbsjfb',publishableKey:'',sessionDbs:{seller:db,admin:db}})).toThrow();
  expect(()=>maakV3StagingIdentityVerifiers({projectRef:'qjidjzhqftohhfuqlsbj',publishableKey:'',sessionDbs:{seller:db,admin:{...db}}})).toThrow();
 });
});
