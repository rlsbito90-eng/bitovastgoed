// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakPreferenceHttp,PREFERENCE_SQL} from './preferenceHttp';
const origin='https://connect.example.invalid',issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',subject='synthetic-investor';
const email='buyer@example.invalid';
const state={accountRevision:3,version:0,nieuwAanbod:false,weekoverzicht:false};
const request=(body:unknown,requestOrigin=origin)=>new Request(origin+'/api/portal/voorkeuren',{method:'POST',headers:{Origin:requestOrigin,Authorization:'Bearer synthetic','Content-Type':'application/json'},body:JSON.stringify(body)});
function setup(){
 const db={query:vi.fn(async(_sql:string,_values:readonly string[])=>({rows:[{result:state}]}))};
 const verify=vi.fn(async()=>({issuer,subject,emailVerified:true}));
 const lookup=vi.fn(async()=>({issuer,subject,email,emailVerified:true}));
 const allowRequest=vi.fn(async()=>true);
 return {db,verify,lookup,allowRequest,handle:maakPreferenceHttp({origin,externalIssuer:issuer,db,verify,lookup,allowRequest})};
}
describe('own account preference HTTP boundary',()=>{
 it('uses verified identity, never a caller-provided recipient',async()=>{
  const {db,handle}=setup();
  expect((await handle(request({actie:'lezen'}))).status).toBe(200);
  expect(db.query).toHaveBeenCalledWith(PREFERENCE_SQL,[issuer,subject,email,'{"actie":"lezen"}']);
  expect((await handle(request({actie:'lezen',accountId:'other'}))).status).toBe(400);
  expect((await handle(request({actie:'lezen'},'https://crm.example.invalid'))).status).toBe(403);
  expect(db.query).toHaveBeenCalledTimes(1);
 });
 it('rejects mismatched provider identity and unconfirmed writes',async()=>{
  const {db,lookup,handle}=setup();
  lookup.mockResolvedValueOnce({issuer,subject:'other',email,emailVerified:true});
  expect((await handle(request({actie:'lezen'}))).status).toBe(403);
  expect(db.query).not.toHaveBeenCalled();
  expect((await handle(request({actie:'opslaan',...state,nieuwAanbod:true}))).status).toBe(503);
  db.query.mockResolvedValueOnce({rows:[{result:{...state,version:1,nieuwAanbod:true}}]});
  expect((await handle(request({actie:'opslaan',...state,nieuwAanbod:true}))).status).toBe(200);
 });
});
