import {describe,it,expect,vi} from 'vitest';
import {maakIdentityVerifier,maakSupabaseIdentityVerifier,maakLiveSessionCheck,LIVE_SESSION_SQL} from './identityVerifier';
const issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
const sub='00000000-0000-4000-8000-000000000001';
const session='00000000-0000-4000-8000-000000000002';
const now=()=>Date.parse('2026-11-29T12:00:00Z');
const claims={iss:issuer,sub,session_id:session,aud:'authenticated',role:'authenticated',exp:now()/1000+60,is_anonymous:false};
const user={id:sub,email:'test@example.invalid',email_confirmed_at:'2026-11-28T12:00:00Z',is_anonymous:false};
const token='header.payload.signature';
function setup(){
 const proof={claims:vi.fn(async():Promise<unknown>=>claims),user:vi.fn(async():Promise<unknown>=>user)};
 return {proof,verify:maakIdentityVerifier(issuer,proof,now)};
}
describe('server identity verifier',()=>{
 it('uses both verified claims and current provider user',async()=>{
  const {proof,verify}=setup();
  expect(await verify(token)).toEqual({issuer,subject:sub,emailVerified:true});
  expect(proof.claims).toHaveBeenCalledWith(token);expect(proof.user).toHaveBeenCalledWith(token);
 });
 it('rejects wrong issuer, expired token, wrong audience, anonymous identity and missing session',async()=>{
  const {proof,verify}=setup();
  for(const patch of [{iss:'https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1'},{exp:now()/1000},{aud:'anon'},{role:'service_role'},{is_anonymous:true},{session_id:null},{nbf:NaN},{nbf:Infinity}]){
   proof.claims.mockResolvedValue({...claims,...patch});expect(await verify(token)).toBeNull();
  }
  expect(proof.user).not.toHaveBeenCalled();
 });
 it('rejects unverified, deleted, banned or mismatching current user',async()=>{
  const {proof,verify}=setup();
  for(const v of [null,{...user,email_confirmed_at:null},{...user,deleted_at:'2026-11-28T12:00:00Z'},{...user,email:'   '},{...user,email_confirmed_at:'2027-01-01T00:00:00Z'},{...user,id:session},{...user,is_anonymous:true},{...user,banned_until:'2027-01-01T00:00:00Z'}]){
   proof.user.mockResolvedValue(v);expect(await verify(token)).toBeNull();
  }
 });
 it('fails closed on bad token or provider failure',async()=>{
  const {proof,verify}=setup();
  expect(await verify('not-a-jwt')).toBeNull();
  proof.claims.mockRejectedValue(new Error('private details'));
  expect(await verify(token)).toBeNull();
 });
 it('refuses unsafe URL and secret keys before creating client',()=>{
  expect(()=>maakSupabaseIdentityVerifier({issuer:issuer+'/other',publishableKey:'sb_publishable_test'})).toThrow();
  expect(()=>maakSupabaseIdentityVerifier({issuer,publishableKey:'sb_secret_test'})).toThrow();
 });
 it('rejects a token that expires during the provider lookup',async()=>{
  let t=now();
  const proof={claims:async()=>claims,user:async()=>{t+=61000;return user;}};
  expect(await maakIdentityVerifier(issuer,proof,()=>t)(token)).toBeNull();
 });
 it('checks the exact verified session on every request and denies revoked sessions',async()=>{
  const sessionActive=vi.fn(async(_issuer:string,_subject:string,_session:string)=>true);
  const proof={claims:async()=>claims,user:async()=>user,sessionActive};
  const verify=maakIdentityVerifier(issuer,proof,now);
  expect(await verify(token)).toEqual({issuer,subject:sub,emailVerified:true});
  expect(sessionActive).toHaveBeenCalledWith(issuer,sub,session);
  sessionActive.mockResolvedValue(false);
  expect(await verify(token)).toBeNull();
  sessionActive.mockRejectedValue(new Error('session store unavailable'));
  expect(await verify(token)).toBeNull();
  expect(sessionActive).toHaveBeenCalledTimes(3);
 });
 it('exposes session identity only with opt-in authoritative session verification',async()=>{
  const sessionActive=vi.fn(async()=>true);
  const proof={claims:async()=>claims,user:async()=>user,sessionActive};
  const verify=maakIdentityVerifier(issuer,proof,now,true);
  expect(await verify(token)).toEqual({issuer,subject:sub,emailVerified:true,sessionId:session});
  expect(sessionActive).toHaveBeenCalledWith(issuer,sub,session);
  sessionActive.mockResolvedValue(false);
  expect(await verify(token)).toBeNull();
  expect(()=>maakIdentityVerifier(issuer,{claims:proof.claims,user:proof.user},now,true)).toThrow('Live session verification required');
  expect(await maakIdentityVerifier(issuer,{...proof,claims:async()=>({...claims,session_id:null})},now,true)(token)).toBeNull();
 });
 it('never sends unverified session claims to the current session store',async()=>{
  const sessionActive=vi.fn(async()=>true);
  const verify=maakIdentityVerifier(issuer,{claims:async()=>({...claims,session_id:'invalid'}),user:async()=>user,sessionActive},now);
  expect(await verify(token)).toBeNull();
  expect(sessionActive).not.toHaveBeenCalled();
 });
});

describe('restricted provider session database adapter',()=>{
 it('queries only the exact verified user and session and never caches approval',async()=>{
  const db={query:vi.fn(async(_statement:string,_values:readonly string[])=>({rows:[{allowed:true}]}))};
  const check=maakLiveSessionCheck(db,issuer);
  expect(await check(issuer,sub,session)).toBe(true);
  expect(db.query).toHaveBeenCalledWith(LIVE_SESSION_SQL,[sub,session]);
  db.query.mockResolvedValue({rows:[{allowed:false}]});
  expect(await check(issuer,sub,session)).toBe(false);
  expect(db.query).toHaveBeenCalledTimes(2);
 });
 it('rejects invalid provider and malformed identifiers without a query',async()=>{
  const db={query:vi.fn(async()=>({rows:[{allowed:true}]}))};
  const check=maakLiveSessionCheck(db,issuer);
  expect(await check('https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1',sub,session)).toBe(false);
  expect(await check(issuer,'invalid',session)).toBe(false);
  expect(await check(issuer,sub,'invalid')).toBe(false);
  expect(db.query).not.toHaveBeenCalled();
 });
 it('rejects malformed or unavailable session database responses',async()=>{
  for(const rows of [[],[{allowed:'true'}],[{allowed:true},{allowed:false}]]){
   await expect(maakLiveSessionCheck({query:async()=>({rows})},issuer)(issuer,sub,session)).rejects.toThrow();
  }
  await expect(maakLiveSessionCheck({query:async()=>{throw Error('offline');}},issuer)(issuer,sub,session)).rejects.toThrow();
 });
});
