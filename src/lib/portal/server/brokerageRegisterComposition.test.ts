// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakCompleteFreshInternalComposition,INTERNAL_HTTP_PORTS,type InternalHttpDbs} from './connectInternalComposition';
import {CRM_LIVE_SESSION_SQL} from './identityVerifier';
import {ROLE_DRAFT_REVIEW_SQL} from './brokerageRoleDraftReviewPort';
import {maakRoleDraftReviewClient} from '../brokerageRoleDraftReviewClient';
import type {RoleDraftResult,RoleDraftCommand} from '../brokerageRoleDraftContract';
import {BROKERAGE_REVIEW_SQL} from './brokerageRegisterReviewPort';
import {maakBrokerageReviewClient} from '../brokerageRegisterReviewClient';
import type {BrokerageCommand} from '../brokerageRegisterContract';
const origin='https://crm.example.invalid';
const config={enabled:true,crmOrigin:origin,sellerOrigin:'https://seller.example.invalid',crmProjectRef:'abcdefghijklmnopqrst',externalProjectRef:'zyxwvutsrqponmlkjihg',crmPublishableKey:'sb_publishable_synthetic_test'};
const id=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const actor=id(1),objectId=id(2);
vi.mock('./identityVerifier',async original=>{
 const actual=await original<typeof import('./identityVerifier')>();
 return {...actual,maakSupabaseIdentityVerifier:({issuer,sessionActive,includeSession}:Parameters<typeof actual.maakSupabaseIdentityVerifier>[0])=>async(token:string)=>{
  if(token!=='crm.a.b'||!sessionActive||!await sessionActive(issuer,'20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000099'))return null;
  return {issuer,subject:'20000000-0000-4000-8000-000000000001',emailVerified:true,...(includeSession?{sessionId:'20000000-0000-4000-8000-000000000099'}:{})};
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

describe('role draft through the authenticated internal review composition',()=>{
 const empty:RoleDraftResult={objectId,revision:0,proposedSide:'onbekend',sellerId:null,changeReason:null,status:'niet_ingesteld'};
 const choice={actie:'concept_registreren',objectId,expectedRevision:0,proposedSide:'koper',sellerId:id(3),changeReason:'Fictieve kosteloze publicatie'} as const satisfies RoleDraftCommand;
 function setupRole({readOnly=false,staleRead=false}={}){
  const base=setup();
  let current=empty,permitted=true,readFailed=false;
  const check=(values:readonly unknown[])=>{if(!permitted||values[0]!==actor||values[1]!==id(99)||values[2]!==objectId)throw Object.assign(Error('denied'),{code:'42501'});};
  const readDb={query:vi.fn(async(sql:string,values:readonly unknown[])=>{
   check(values);if(sql!==ROLE_DRAFT_REVIEW_SQL.read||values.length!==3||readFailed)throw Error('unexpected role read');return {rows:[{result:staleRead?empty:current}]};
  })};
  const writeDb={query:vi.fn(async(sql:string,values:readonly unknown[])=>{
   check(values);if(sql!==ROLE_DRAFT_REVIEW_SQL.append||values.length!==7)throw Error('unexpected role append');
   if(values[3]!==current.revision)throw Object.assign(Error('stale'),{code:'40001'});
   if(values[5]!==id(3)&&values[4]!=='onbekend')throw Object.assign(Error('seller mismatch'),{code:'42501'});
   current={objectId,revision:current.revision+1,proposedSide:values[4] as RoleDraftResult['proposedSide'],sellerId:values[5] as string|null,changeReason:values[6] as string,status:'concept'};
   return {rows:[{result:current}]};
  })};
  const deps={...base.deps,roleDraftReview:{readDb,...(!readOnly?{writeDb}:{})}};
  const server=maakCompleteFreshInternalComposition(config,deps);
  const raw=(body:unknown,token='crm.a.b',requestOrigin=origin)=>server(new Request(origin+'/api/internal/connect/bemiddelingsrol',{method:'POST',headers:{Origin:requestOrigin,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)}));
  const send=(async(input,init)=>{const h=new Headers(init?.headers);h.set('Origin',origin);return server(new Request(input,{...init,headers:h}));}) as typeof fetch;
  const client=maakRoleDraftReviewClient(origin,async()=>'crm.a.b',send);
  return {...base,server,raw,client,roleRead:readDb,roleWrite:writeDb,roleDeps:deps,setPermitted:(v:boolean)=>{permitted=v;},setReadFailed:(v:boolean)=>{readFailed=v;}};
 }
 it('registers only role concept and independently reads it; commercial register remains separate',async()=>{
  const x=setupRole();
  expect(await x.client({actie:'lezen',objectId})).toEqual(empty);
  expect(await x.client(choice)).toEqual({...empty,revision:1,proposedSide:'koper',sellerId:id(3),changeReason:choice.changeReason,status:'concept'});
  expect(x.roleWrite.query).toHaveBeenCalledExactlyOnceWith(ROLE_DRAFT_REVIEW_SQL.append,[actor,id(99),objectId,0,'koper',id(3),choice.changeReason]);
  expect(x.roleRead.query).toHaveBeenCalledTimes(2);
  expect(x.roleRead.query).toHaveBeenLastCalledWith(ROLE_DRAFT_REVIEW_SQL.read,[actor,id(99),objectId]);
  expect(x.writeDb.query).not.toHaveBeenCalled();
  expect(await x.client({actie:'lezen',objectId})).toMatchObject({revision:1});
  expect((await x.raw(choice)).status).toBe(409);
  expect((await x.raw({...choice,expectedRevision:1,proposedSide:'verkoper'})).status).toBe(200);
  expect(await x.client({actie:'lezen',objectId})).toMatchObject({revision:2,proposedSide:'verkoper',status:'concept'});
  expect(await x.server(new Request(origin+'/api/internal/connect/commerciele-afspraken',{method:'POST',headers:{Origin:origin,Authorization:'Bearer crm.a.b','Content-Type':'application/json'},body:JSON.stringify(list)}))).toHaveProperty('status',200);
 });
 it('rejects spoofed actor, missing/revoked session, other origin, budget, party or object, and missing writer',async()=>{
  const x=setupRole();
  expect((await x.raw(choice,'ext.a.b')).status).toBe(401);
  expect((await x.raw(choice,'crm.a.b','https://other.invalid')).status).toBe(403);
  x.setSession(false);expect((await x.raw(choice)).status).toBe(401);x.setSession(true);
  x.setBudget(false);expect((await x.raw(choice)).status).toBe(429);x.setBudget(true);
  for(const body of [{...choice,actor:id(9)},{...choice,sessionId:id(9)},{...choice,proposedSide:'beide'},{...choice,status:'bevestigd'}])expect((await x.raw(body)).status).toBe(400);
  expect(x.roleWrite.query).not.toHaveBeenCalled();
  x.setPermitted(false);expect((await x.raw(choice)).status).toBe(403);x.setPermitted(true);
  expect((await x.raw({...choice,objectId:id(9)})).status).toBe(403);
  expect((await x.raw({...choice,sellerId:id(9)})).status).toBe(403);
  const ro=setupRole({readOnly:true});expect((await ro.raw(choice)).status).toBe(403);expect(ro.roleWrite.query).not.toHaveBeenCalled();
 });
 it('fails closed on absent readback and never retries append',async()=>{
  const x=setupRole({staleRead:true});expect((await x.raw(choice)).status).toBe(503);
  expect(x.roleWrite.query).toHaveBeenCalledTimes(1);expect(x.roleRead.query).toHaveBeenCalledTimes(1);
  const y=setupRole();y.setReadFailed(true);expect((await y.raw(choice)).status).toBe(503);expect(y.roleWrite.query).toHaveBeenCalledTimes(1);
 });
 it('keeps route absent by default and prevents production or shared-port configuration',async()=>{
  const x=setupRole(),base=maakCompleteFreshInternalComposition(config,x.deps);
  const request=()=>new Request(origin+'/api/internal/connect/bemiddelingsrol',{method:'POST',headers:{Origin:origin,Authorization:'Bearer crm.a.b','Content-Type':'application/json'},body:JSON.stringify(choice)});
  expect((await base(request())).status).toBe(404);
  expect(()=>maakRoleDraftReviewClient('https://bitovastgoed.vercel.app',async()=>null)).toThrow();
  expect(()=>maakCompleteFreshInternalComposition({...config,crmOrigin:'https://bitovastgoed.vercel.app'},x.roleDeps)).toThrow();
  expect(()=>maakCompleteFreshInternalComposition(config,x.roleDeps,'production-candidate')).toThrow();
  for(const roleDraftReview of [{readDb:x.dbs.history,writeDb:x.roleWrite},{readDb:x.readDb,writeDb:x.roleWrite},{readDb:x.roleRead,writeDb:x.roleRead}]){
   const shared=maakCompleteFreshInternalComposition(config,{...x.roleDeps,roleDraftReview});
   expect((await shared(request())).status).toBe(503);
  }
 });
});
