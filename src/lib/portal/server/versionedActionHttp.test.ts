// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakAgreementHttp,maakVersionedActionExecutor,V1_ACTION_SQL} from './agreementHttp';
const origin='https://connect.example.invalid',issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
const identity={issuer,subject:'synthetic',emailVerified:true};
const id='20000000-0000-4000-8000-000000000001',proof='30000000-0000-4000-8000-000000000001';
const cmd={actie:'interesse' as const,id,revision:1};
function setup(){
 const result={ok:true,id,revision:1,bewijs:proof};
 const query=vi.fn(async(_sql:string,_values:readonly (string|number|null)[])=>({rows:[{result}]}));
 const lookup=vi.fn(async()=>({...identity,email:' Person@Example.Invalid '}));
 const execute=maakVersionedActionExecutor({query},issuer,lookup);
 const route=maakAgreementHttp({origin,externalIssuer:issuer,internalIssuer,verify:async()=>identity,allowRequest:async()=>true,execute});
 const send=(body:unknown,url=origin+'/api/portal/voorwaarden')=>route(new Request(url,{method:'POST',headers:{Origin:origin,Authorization:'Bearer synthetic','Content-Type':'application/json'},body:JSON.stringify(body)}));
 return {query,lookup,execute,send};
}
describe('strict V1 investor action transport',()=>{
 it('passes the current provider identity and validated command to a single bound database call',async()=>{
  const s=setup();
  const r=await s.send(cmd);expect(r.status).toBe(200);
  expect(await r.json()).toEqual({ok:true,id,revision:1,bewijs:proof});
  expect(s.query).toHaveBeenCalledWith(V1_ACTION_SQL,[issuer,identity.subject,'person@example.invalid',JSON.stringify(cmd)]);
 });
 it('never sends legacy agreement commands to the database',async()=>{
  const s=setup();
  expect((await s.send({actie:'voorwaarden',id,revision:1,kind:'fee'})).status).toBe(409);
  expect((await s.send({actie:'bevestigen',id,revision:1,kind:'fee',hash:'a'.repeat(64),bevoegd:true,akkoord:true})).status).toBe(409);
  expect(s.query).not.toHaveBeenCalled();
 });
 it('denies changed identity, malformed commands, and wrong request origin',async()=>{
  const s=setup();
  expect((await s.send({...cmd,relationId:id})).status).toBe(400);
  expect((await s.send(cmd,'https://wrong.example.invalid/api/portal/voorwaarden')).status).toBe(404);
  s.lookup.mockResolvedValue({...identity,subject:'another',email:'person@example.invalid'});
  expect((await s.send(cmd)).status).toBe(409);
  expect(s.query).not.toHaveBeenCalled();
 });
 it('does not confirm a response for a different object or failed database transaction',async()=>{
  const s=setup();
  s.query.mockResolvedValue({rows:[{result:{ok:true,id,revision:2,bewijs:proof}}]});
  expect((await s.send(cmd)).status).toBe(503);
  s.query.mockRejectedValue(new Error('terms_not_available'));
  expect((await s.send(cmd)).status).toBe(409);
 });
});
