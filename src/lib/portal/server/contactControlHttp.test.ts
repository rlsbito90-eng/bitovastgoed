// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakContactControlHttp,CONTACT_READ_SQL,CONTACT_CHANGE_SQL} from './contactControlHttp';
import {maakContactControlClient} from '../contactControlClient';
const origin='https://crm.example.invalid',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
const actor='00000000-0000-4000-8000-000000000001',relatieId='00000000-0000-4000-8000-000000000010',contactpersoonId='00000000-0000-4000-8000-000000000011';
const state={relatieId,contactpersoonId,revision:0,geblokkeerd:false,goedgekeurd:2};
const result={relatieId,contactpersoonId,revision:1,geblokkeerd:true,opgeschort:2};
function setup(){
 const query=vi.fn(async(_sql:string,_values:readonly (string|number|boolean)[]):Promise<{rows:readonly unknown[]} >=>({rows:[{result:state}]}));
 const verify=vi.fn(async()=>({issuer:internalIssuer,subject:actor,emailVerified:true}));
 const http=maakContactControlHttp({origin,internalIssuer,externalIssuer,verify,allowRequest:async()=>true,db:{query}});
 const send=((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return http(new Request(origin+path,{...init,headers}));}) as typeof fetch;
 const client=maakContactControlClient(async()=>'synthetic',send);
 return {query,verify,client,http};
}
describe('contact management HTTP contract',()=>{
 it('uses the verified internal actor and exact scoped revision, not caller identity',async()=>{
  const s=setup();
  expect(await s.client.read(relatieId,contactpersoonId)).toEqual(state);
  expect(s.query).toHaveBeenCalledWith(CONTACT_READ_SQL,[actor,relatieId,contactpersoonId]);
  s.query.mockResolvedValue({rows:[{result}]});
  expect(await s.client.change(state,true,'  Synthetic reason  ')).toEqual(result);
  expect(s.query).toHaveBeenLastCalledWith(CONTACT_CHANGE_SQL,[actor,relatieId,contactpersoonId,0,true,'Synthetic reason']);
 });
 it('denies external identity before data access',async()=>{
  const s=setup();s.verify.mockResolvedValue({issuer:externalIssuer,subject:actor,emailVerified:true});
  await expect(s.client.read(relatieId,contactpersoonId)).rejects.toThrow();
  expect(s.query).not.toHaveBeenCalled();
 });
 it('rejects unauthorized database actor and stale revision',async()=>{
  const s=setup();
  s.query.mockRejectedValueOnce(Object.assign(new Error('internal_actor_required'),{code:'42501'}));
  await expect(s.client.read(relatieId,contactpersoonId)).rejects.toThrow();
  s.query.mockRejectedValueOnce(new Error('contact_control_conflict'));
  await expect(s.client.change(state,true,'Reason')).rejects.toThrow();
 });
 it('rejects missing reason and mismatched response scope',async()=>{
  const s=setup();
  await expect(s.client.change(state,true,' ')).rejects.toThrow();
  expect(s.query).not.toHaveBeenCalled();
  s.query.mockResolvedValue({rows:[{result:{...result,revision:2}}]});
  await expect(s.client.change(state,true,'Reason')).rejects.toThrow();
 });
 it('rejects forged actor and incorrect origin',async()=>{
  const s=setup();
  const send=(body:unknown,source=origin)=>s.http(new Request(origin+'/api/internal/connect/contacttoegang',{method:'POST',headers:{Origin:source,Authorization:'Bearer synthetic','Content-Type':'application/json'},body:JSON.stringify(body)}));
  expect((await send({actie:'lezen',relatieId,contactpersoonId,actorId:actor})).status).toBe(400);
  expect((await send({actie:'lezen',relatieId,contactpersoonId},'https://connect.example.invalid')).status).toBe(403);
  expect(s.query).not.toHaveBeenCalled();
 });
});