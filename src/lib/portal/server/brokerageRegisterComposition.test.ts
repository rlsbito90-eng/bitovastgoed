// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakCompleteFreshInternalComposition,INTERNAL_HTTP_PORTS,type InternalHttpDbs} from './connectInternalComposition';
import {CRM_LIVE_SESSION_SQL} from './identityVerifier';
import {BROKERAGE_REVIEW_SQL} from './brokerageRegisterReviewPort';
import {maakBrokerageReviewClient} from '../brokerageRegisterReviewClient';
import type {BrokerageCommand} from '../brokerageRegisterContract';
const origin='https://crm.example.invalid';
const config={enabled:true,crmOrigin:origin,sellerOrigin:'https://seller.example.invalid',crmProjectRef:'abcdefghijklmnopqrst',externalProjectRef:'zyxwvutsrqponmlkjihg',crmPublishableKey:'sb_publishable_synthetic_test'};
const id=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const actor=id(1),objectId=id(2);
vi.mock('./identityVerifier',async original=>{
 const actual=await original<typeof import('./identityVerifier')>();
 return {...actual,maakSupabaseIdentityVerifier:({issuer,sessionActive}:Parameters<typeof actual.maakSupabaseIdentityVerifier>[0])=>async(token:string)=>{
  if(token!=='crm.a.b'||!sessionActive||!await sessionActive(issuer,'20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000099'))return null;
  return {issuer,subject:'20000000-0000-4000-8000-000000000001',emailVerified:true};
 }};
});
const list={actie:'lezen',objectId,after:null} as const;
const append={actie:'registreren',objectId,streamId:null,payerId:id(3),side:'verkoper',expectedRevision:0,payload:{status:'concept',basis_kind:'vast_bedrag',basis_cents:null,basis_description:'Vaste vergoeding',rate_bp:null,fixed_cents:1000000,bito_share_bp:10000,partner_allocations:[],bid_id:null,deal_id:null,exact_terms:null,evidence_reference:null,change_reason:'Nieuw'}} satisfies BrokerageCommand;
function setup(review=true){
 let session=true,budget=true,admin=true,conflict=false;
 const no=()=>({query:vi.fn(async()=>{throw Error('Unexpected port');})});
 const dbs=Object.fromEntries(INTERNAL_HTTP_PORTS.map(k=>[k,no()])) as InternalHttpDbs;
 dbs.internalBudget.query=vi.fn(async()=>({rows:[{allowed:budget}]}));
 dbs.account.query=vi.fn(async(sql)=>({rows:[{allowed:sql===CRM_LIVE_SESSION_SQL&&session}]}));
 const readDb={query:vi.fn(async(sql:string,params:readonly unknown[])=>{
  if(sql===BROKERAGE_REVIEW_SQL.linked){if(!admin||params[0]!==actor||params[1]!=='deal'||params[2]!==id(5)||params[3]!==objectId)throw Object.assign(Error('denied'),{code:'42501'});return {rows:[{result:[]}]};}
  if(!admin||params[0]!==actor||params[1]!==objectId)throw Object.assign(Error('denied'),{code:'42501'});
  if(sql!==BROKERAGE_REVIEW_SQL.list)throw Error('unexpected read');return {rows:[{result:[]}]};
 })};
 const writeDb={query:vi.fn(async(sql:string,params:readonly unknown[])=>{
  if(!admin||params[0]!==actor||params[1]!==objectId)throw Object.assign(Error('denied'),{code:'42501'});
  if(conflict)throw Object.assign(Error('stale'),{code:'40001'});
  if(sql!==BROKERAGE_REVIEW_SQL.append)throw Error('unexpected write');return {rows:[{result:{streamId:id(4),revision:1}}]};
 })};
 const deps={createDbs:()=>dbs,lookupApplicant:async()=>null,trustedClientKey:async()=>'a'.repeat(64),...(review?{brokerageReview:{readDb,writeDb}}:{})};
 const server=maakCompleteFreshInternalComposition(config,deps);
 const send=(async(input,init)=>{const h=new Headers(init?.headers);h.set('Origin',origin);return server(new Request(input,{...init,headers:h}));}) as typeof fetch;
 const client=maakBrokerageReviewClient(origin,async()=>'crm.a.b',send);
 const raw=(body:unknown,token='crm.a.b',requestOrigin=origin)=>server(new Request(origin+'/api/internal/connect/commerciele-afspraken',{method:'POST',headers:{Origin:requestOrigin,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)}));
 return {client,raw,readDb,writeDb,dbs,deps,setSession:(v:boolean)=>{session=v;},setBudget:(v:boolean)=>{budget=v;},setAdmin:(v:boolean)=>{admin=v;},setConflict:(v:boolean)=>{conflict=v;}};
}
describe('authenticated synthetic commercial register composition',()=>{
 it('round-trips validated read and append using separate ports',async()=>{
  const s=setup();
  expect(await s.client(list)).toEqual({actie:'lezen',objectId,items:[]});
  expect(s.readDb.query).toHaveBeenCalledWith(BROKERAGE_REVIEW_SQL.list,[actor,objectId,null]);
  expect(s.writeDb.query).not.toHaveBeenCalled();
  expect(await s.client(append)).toEqual({actie:'registreren',objectId,streamId:id(4),revision:1});
  expect(s.writeDb.query).toHaveBeenCalledWith(BROKERAGE_REVIEW_SQL.append,[actor,objectId,null,id(3),'verkoper',0,JSON.stringify(append.payload)]);
  expect(s.dbs.account.query).toHaveBeenCalledTimes(2);
  expect(s.dbs.internalBudget.query).toHaveBeenCalledTimes(2);
 });
 it('denies foreign token, origin, revoked session, budget, actor spoof and nonadmin',async()=>{
  const s=setup();expect((await s.raw(list,'ext.a.b')).status).toBe(401);
  expect((await s.raw(list,'crm.a.b','https://other.invalid')).status).toBe(403);
  s.setSession(false);expect((await s.raw(append)).status).toBe(401);s.setSession(true);
  s.setBudget(false);expect((await s.raw(append)).status).toBe(429);s.setBudget(true);
  expect((await s.raw({...append,actor:id(9)})).status).toBe(400);
  expect(s.writeDb.query).not.toHaveBeenCalled();
  s.setAdmin(false);expect((await s.raw(append)).status).toBe(403);s.setAdmin(true);
  s.setConflict(true);expect((await s.raw(append)).status).toBe(409);
  expect(s.writeDb.query).toHaveBeenCalledTimes(2);
 });
 it('dispatches scoped linked view only to reader',async()=>{
  const s=setup();const c={actie:'gekoppeld',scope:'deal',targetId:id(5),objectId,after:null} as const;
  expect(await s.client(c)).toEqual({actie:'gekoppeld',scope:'deal',targetId:id(5),objectId,items:[]});
  expect(s.readDb.query).toHaveBeenCalledWith(BROKERAGE_REVIEW_SQL.linked,[actor,'deal',id(5),objectId,null]);expect(s.writeDb.query).not.toHaveBeenCalled();
  expect((await s.raw({...c,targetId:id(6)})).status).toBe(403);
 });
 it('keeps default route absent and refuses real origin or shared port',async()=>{
  const s=setup(false);expect((await s.raw(list)).status).toBe(404);
  const x=setup();
  expect(()=>maakCompleteFreshInternalComposition({...config,crmOrigin:'https://crm.example.com'},x.deps)).toThrow();
  const server=maakCompleteFreshInternalComposition(config,{...x.deps,brokerageReview:{readDb:x.dbs.history,writeDb:x.writeDb}});
  expect((await server(new Request(origin+'/api/internal/connect/commerciele-afspraken',{method:'POST',headers:{Origin:origin,Authorization:'Bearer crm.a.b','Content-Type':'application/json'},body:JSON.stringify(list)}))).status).toBe(503);
 });
});
