// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakConnectRateLimit,RATE_BUDGET_SQL} from './connectRateLimit';
const origins={crm:'https://crm.example.invalid',portal:'https://connect.example.invalid',seller:'https://connect.example.invalid'};
const key='a'.repeat(64);
const request=(origin=origins.portal,path='/api/portal/aanbod')=>new Request(origin+path,{method:'POST',headers:{Origin:origin,'X-Forwarded-For':'untrusted'}});
describe('Connect ingress rate boundary',()=>{
 it('queries a shared store with trusted pseudonym, never forwarded headers',async()=>{
  const db={query:vi.fn(async(_s:string,_v:readonly string[])=>({rows:[{allowed:true}]}))};
  const trustedClientKey=vi.fn(async()=>key);
  const allow=maakConnectRateLimit({origins,db,trustedClientKey});
  expect(await allow(request())).toBe(true);
  expect(db.query).toHaveBeenLastCalledWith(RATE_BUDGET_SQL,['portal',key]);
  expect(await allow(request(origins.crm,'/api/internal/connect/accounts'))).toBe(true);
  expect(db.query).toHaveBeenLastCalledWith(RATE_BUDGET_SQL,['crm',key]);
  expect(await allow(request(origins.seller,'/api/verkoper/mandaat'))).toBe(true);
  expect(db.query).toHaveBeenLastCalledWith(RATE_BUDGET_SQL,['seller',key]);
 });
 it('denies missing trusted identity and wrong origin without database access',async()=>{
  const db={query:vi.fn(async()=>({rows:[{allowed:true}]}))};
  const allow=maakConnectRateLimit({origins,db,trustedClientKey:async()=>null});
  expect(await allow(request())).toBe(false);
  expect(await allow(request(origins.crm))).toBe(false);
  expect(db.query).not.toHaveBeenCalled();
 });
 it('fails closed on denial, unexpected store output and outage',async()=>{
  for(const rows of [[],[{allowed:false}],[{allowed:'true'}],[{allowed:true},{allowed:true}]]){
   const allow=maakConnectRateLimit({origins,db:{query:async()=>({rows})},trustedClientKey:async()=>key});
   expect(await allow(request())).toBe(false);
  }
  expect(await maakConnectRateLimit({origins,db:{query:async()=>{throw Error('offline');}},trustedClientKey:async()=>key})(request())).toBe(false);
 });
});
