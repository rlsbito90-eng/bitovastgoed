// @vitest-environment node
import {describe,it,expect,vi,beforeEach} from 'vitest';
const provider=vi.hoisted(()=>({create:vi.fn(),claims:vi.fn(),user:vi.fn(),directory:vi.fn()}));
vi.mock('@supabase/supabase-js',()=>({createClient:provider.create}));
import {makeProductionCrmEntry,makeReviewedInternalRuntime,OPERATOR_PROFILE_PRODUCTION_APPROVED} from './production-server';
import {APPROVED_PRODUCTION_IDENTITY as identity} from '../portal-server/production-boundary.mjs';
import {ROLE_SESSION_SQL,assertRoleSessionQuery} from '../portal-server/production-role-session-queries.mjs';
import {BROKERAGE_SQL,assertBrokerageProductionQuery} from '../portal-server/production-brokerage-queries.mjs';
import {assertInternalProductionQuery} from '../portal-server/production-internal-db.mjs';
import {INTERNAL_HTTP_PORTS,INTERNAL_BUDGET_SQL,type InternalHttpDbs} from '../src/lib/portal/server/connectInternalComposition';
import {CRM_LIVE_SESSION_SQL} from '../src/lib/portal/server/identityVerifier';
import {ADMIN_SQL,FRESH_WORKSPACE_SQL,FRESH_FOLLOWUP_SQL} from '../src/lib/portal/server/freshAdminPorts';
import {FRESH_OBJECT_HISTORY_SQL} from '../src/lib/portal/server/freshHistoryPorts';
import {CONTACT_READ_SQL} from '../src/lib/portal/server/contactControlHttp';

const actor='11111111-1111-4111-8111-111111111111',session='22222222-2222-4222-8222-222222222222',objectId='33333333-3333-4333-8333-333333333333',relatieId='44444444-4444-4444-8444-444444444444',contactpersoonId='55555555-5555-4555-8555-555555555555',applicant='66666666-6666-4666-8666-666666666666',account='77777777-7777-4777-8777-777777777777';
const origin=identity.crmOrigin,issuer='https://'+identity.crmProjectRef+'.supabase.co/auth/v1',external='https://'+identity.externalProjectRef+'.supabase.co/auth/v1';
const env={BITO_CONNECT_INTERNAL_CRM_PUBLISHABLE_KEY:'sb_publishable_synthetic',BITO_CONNECT_INTERNAL_DIRECTORY_SECRET:'sb_secret_synthetic',BITO_CONNECT_INTERNAL_INGRESS_SECRET:'a'.repeat(64)};
const req=(path:string,cmd:unknown,token='Bearer a.b.c',ip='192.0.2.19')=>new Request(origin+'/api/internal/connect/'+path,{method:'POST',headers:{Origin:origin,Authorization:token,'Content-Type':'application/json','x-vercel-forwarded-for':ip},body:JSON.stringify(cmd)});
const workspace={ok:true,objectId,concept:null,relatieOpties:[],accountOpties:[]};
function fixture({live=true,wrongScope=false,denyBudget=false,denyPublication=false,brokerage=false,readOnly=false,roleDraft=false,staleRole=false,sharedRole=false}={}){
 const events:{port:string;sql:string;values:readonly (string|number|boolean|null)[]}[]=[];
 const dbs=Object.fromEntries(INTERNAL_HTTP_PORTS.map(port=>[port,{query:vi.fn(async(sql:string,values:readonly (string|number|boolean|null)[])=>{
  assertInternalProductionQuery(port,sql,values);
  events.push({port,sql,values});
  if(sql===INTERNAL_BUDGET_SQL)return {rows:[{allowed:!denyBudget}]};
  if(sql===CRM_LIVE_SESSION_SQL)return {rows:[{allowed:live}]};
  expect(values[0]).toBe(actor);
  let result:unknown;
  switch(sql){
   case ADMIN_SQL.inbox:result=[{id:account,status:'in_beoordeling',revision:0,relatieId:null,contactpersoonId:null,issuer:external,subject:applicant,naam:'Synthetic applicant'}];break;
   case ADMIN_SQL.contacts:result=[];break;
   case ADMIN_SQL.template:result={key:'platform_nl',concept:null,beoordeeld:false,laatsteVersie:null};break;
   case ADMIN_SQL.activationStatus:result={latest:null,current:null};break;
   case ADMIN_SQL.invite:result={ok:true,objectId,contacten:[],uitnodigingen:[],link:null};break;
   case FRESH_WORKSPACE_SQL:if(denyPublication)throw Object.assign(Error('denied'),{code:'42501'});result={...workspace,objectId:wrongScope?relatieId:objectId};break;
   case FRESH_OBJECT_HISTORY_SQL:case FRESH_FOLLOWUP_SQL:result={ok:true,objectId,relatieId:null,items:[],nextCursor:null};break;
   case CONTACT_READ_SQL:result={relatieId,contactpersoonId,revision:0,geblokkeerd:false,goedgekeurd:0};break;
   default:throw Error('Unexpected SQL');
  }
  return {rows:[{result}]};
 })}])) as InternalHttpDbs;
 let savedRevision:Record<string,unknown>|null=null;
 const readDb={query:vi.fn(async(sql:string,values:readonly (string|number|boolean|null)[])=>{assertBrokerageProductionQuery('read',sql,values);events.push({port:'brokerage-read',sql,values});return {rows:[{result:sql===BROKERAGE_SQL.history&&savedRevision?[savedRevision]:[]}]};})};
 const writeDb={query:vi.fn(async(sql:string,values:readonly (string|number|boolean|null)[])=>{assertBrokerageProductionQuery('write',sql,values);events.push({port:'brokerage-write',sql,values});savedRevision={...JSON.parse(String(values[6])),stream_id:account,revision:1,gross_cents:10000,created_by:actor,created_at:'2026-12-12T12:00:00Z'};return {rows:[{result:{streamId:account,revision:1}}]};})};
 const empty={objectId,revision:0,proposedSide:'onbekend',sellerId:null,changeReason:null,status:'niet_ingesteld'};
 let roleResult:Record<string,unknown>=empty;
 const roleRead={query:vi.fn(async(sql:string,values:readonly (string|number|boolean|null)[])=>{assertRoleSessionQuery('read',sql,values);events.push({port:'role-read',sql,values});expect(values).toEqual([actor,session,objectId]);return {rows:[{result:staleRole?empty:roleResult}]};})};
 const roleWrite={query:vi.fn(async(sql:string,values:readonly (string|number|boolean|null)[])=>{assertRoleSessionQuery('write',sql,values);events.push({port:'role-write',sql,values});expect(values.slice(0,3)).toEqual([actor,session,objectId]);roleResult={objectId,revision:Number(values[3])+1,proposedSide:values[4],sellerId:values[5],changeReason:values[6],status:'concept'};return {rows:[{result:roleResult}]};})};
 const server=makeReviewedInternalRuntime(env,identity,()=>dbs,true,brokerage||roleDraft?'durable-v2':'legacy',brokerage?()=>({readDb,...(!readOnly?{writeDb}:{})}):undefined,roleDraft?()=>({readDb:sharedRole?dbs.history:roleRead,...(!readOnly?{writeDb:roleWrite}:{})}):undefined);
 return {server,events,dbs,readDb,writeDb,roleRead,roleWrite};
}
beforeEach(()=>{
 vi.resetAllMocks();
 provider.claims.mockResolvedValue({data:{claims:{iss:issuer,aud:'authenticated',role:'authenticated',sub:actor,session_id:session,exp:Math.floor(Date.now()/1000)+3600}},error:null});
 provider.user.mockResolvedValue({data:{user:{id:actor,email:'crm@example.invalid',email_confirmed_at:'2025-01-01T00:00:00Z'}},error:null});
 provider.directory.mockResolvedValue({data:{user:{id:applicant,email:'applicant@example.invalid',email_confirmed_at:'2025-01-01T00:00:00Z'}},error:null});
 provider.create.mockImplementation((url:string,key:string)=>{
  if(url===external.replace('/auth/v1','')&&key===env.BITO_CONNECT_INTERNAL_DIRECTORY_SECRET)return {auth:{admin:{getUserById:provider.directory}}};
  if(url===issuer.replace('/auth/v1','')&&key===env.BITO_CONNECT_INTERNAL_CRM_PUBLISHABLE_KEY)return {auth:{getClaims:provider.claims,getUser:provider.user}};
  throw Error('Wrong provider or credential');
 });
});
describe('actual production runtime assembly with synthetic verified sessions',()=>{
 it('exercises all seven isolated SQL transports with valid CRM actor, session, scoped responses and separate directory',async()=>{
  const {server,events}=fixture();
  const cases=[
   ['accounts',{actie:'lezen',cursor:null}],
   ['templates',{actie:'lezen',key:'platform_nl'}],
   ['mandaatlink',{actie:'lezen',objectId}],
   ['publicatie',{actie:'lezen',objectId}],
   ['voorwaardenhistorie',{actie:'historie',objectId,relatieId:null,cursor:null}],
   ['interesse',{actie:'interesse_historie',objectId,relatieId:null,cursor:null}],
   ['contacttoegang',{actie:'lezen',relatieId,contactpersoonId}],
   ['platform-activering',{actie:'lezen'}],
  ] as const;
  for(const [path,cmd] of cases){
   const r=await server(req(path,cmd));
   expect(r.status,path).toBe(200);expect(r.headers.get('Cache-Control')).toBe('private, no-store');
   if(path==='accounts'){const x=await r.json();expect(x.items[0].email).toBe('applicant@example.invalid');expect(x.items[0].subject).toBeUndefined();}
  }
  expect(new Set(events.map(e=>e.port))).toEqual(new Set(INTERNAL_HTTP_PORTS));
  expect(events.filter(e=>e.sql===CRM_LIVE_SESSION_SQL).map(e=>e.values)).toEqual(cases.map(()=>[actor,session]));
  const keys=events.filter(e=>e.sql===INTERNAL_BUDGET_SQL).map(e=>e.values[0]);
  expect(keys.length).toBe(cases.length);expect(new Set(keys).size).toBe(1);expect(keys[0]).toMatch(/^[a-f0-9]{64}$/);expect(keys[0]).not.toBe('192.0.2.19');
  expect(provider.directory).toHaveBeenCalledExactlyOnceWith(applicant);
 });
 it('expired live session and foreign issuer never reach a domain command',async()=>{
  const a=fixture({live:false});expect((await a.server(req('publicatie',{actie:'lezen',objectId}))).status).toBe(401);
  expect(a.events.map(e=>e.sql)).toEqual([INTERNAL_BUDGET_SQL,CRM_LIVE_SESSION_SQL]);
  provider.claims.mockResolvedValue({data:{claims:{iss:external,aud:'authenticated',role:'authenticated',sub:actor,session_id:session,exp:Math.floor(Date.now()/1000)+3600}},error:null});
  const b=fixture();expect((await b.server(req('publicatie',{actie:'lezen',objectId}))).status).toBe(401);expect(b.events.map(e=>e.sql)).toEqual([INTERNAL_BUDGET_SQL]);
 });
 it('budget denial, malformed IP, forged actor and mismatched scope fail closed',async()=>{
  const a=fixture({denyBudget:true});expect((await a.server(req('publicatie',{actie:'lezen',objectId}))).status).toBe(429);expect(a.events.map(e=>e.sql)).toEqual([INTERNAL_BUDGET_SQL]);
  const b=fixture();expect((await b.server(req('publicatie',{actie:'lezen',objectId},'Bearer a.b.c','192.0.2.19, 192.0.2.20'))).status).toBe(429);expect(b.events).toEqual([]);
  expect((await b.server(req('publicatie',{actie:'lezen',objectId,actor:applicant}))).status).toBe(400);
  expect(b.events.some(e=>e.sql===FRESH_WORKSPACE_SQL)).toBe(false);
  const c=fixture({wrongScope:true});expect((await c.server(req('publicatie',{actie:'lezen',objectId}))).status).toBe(503);
  const d=fixture({denyPublication:true});expect((await d.server(req('publicatie',{actie:'lezen',objectId}))).status).toBe(403);
 });
 it('separate activation and invitation actions remain blocked even with valid internal session',async()=>{
  const {server,events}=fixture();
  expect((await server(req('platform-activering',{actie:'activeren',releaseId:objectId,expectedTermsId:null,hash:'a'.repeat(64),bevestigd:true}))).status).toBe(403);
  expect((await server(req('mandaatlink',{actie:'uitnodigen',objectId,expectedMandate:null,partijId:relatieId,contactId:contactpersoonId,voorwaarden:{object:'Synthetic',vorm:'publicatie',dagen:45,nawerkingMaanden:12,uiterlijkPubliceren:null,tekst:'Synthetic terms',uitzonderingen:'',niveau:'besloten',locatie:'verborgen',media:{fotos:false,documenten:false}},gecontroleerd:true}))).status).toBe(403);
  expect(events.every(e=>[INTERNAL_BUDGET_SQL,CRM_LIVE_SESSION_SQL].includes(e.sql))).toBe(true);
 });
 it('new commercial route is absent by default; exact production candidate reuses verified actor and separate ports',async()=>{
  const base=fixture();expect((await base.server(req('commerciele-afspraken',{actie:'lezen',objectId,after:null}))).status).toBe(404);expect(base.events).toEqual([]);
  const x=fixture({brokerage:true});
  const read=await x.server(req('commerciele-afspraken',{actie:'lezen',objectId,after:null}));
  expect(read.status).toBe(200);expect(await read.json()).toEqual({actie:'lezen',objectId,items:[]});
  expect(x.events.map(e=>e.sql)).toEqual([INTERNAL_BUDGET_SQL,CRM_LIVE_SESSION_SQL,BROKERAGE_SQL.list]);
  expect(x.readDb.query).toHaveBeenCalledWith(BROKERAGE_SQL.list,[actor,objectId,null]);
  const cmd={actie:'registreren',objectId,streamId:null,payerId:relatieId,side:'verkoper',expectedRevision:0,payload:{status:'concept',basis_kind:'vast_bedrag',basis_cents:null,basis_description:'Test',rate_bp:null,fixed_cents:10000,bito_share_bp:10000,partner_allocations:[],bid_id:null,deal_id:null,exact_terms:null,evidence_reference:null,change_reason:'Nieuw'}};
  const saved=await x.server(req('commerciele-afspraken',cmd));expect(saved.status).toBe(200);
  expect(await saved.json()).toEqual({actie:'registreren',objectId,streamId:account,revision:1});
  expect(x.writeDb.query).toHaveBeenCalledTimes(1);
  expect(x.readDb.query).toHaveBeenCalledWith(BROKERAGE_SQL.history,[actor,objectId,account,null]);
  expect((await x.server(req('commerciele-afspraken',{...cmd,actor:applicant}))).status).toBe(400);
  expect((await x.server(req('commerciele-afspraken',{...cmd,streamId:account,expectedRevision:2,payload:{...cmd.payload,status:'akkoord_gecontroleerd',exact_terms:'Test akkoord',evidence_reference:'test'}}))).status).toBe(403);
  expect(x.writeDb.query).toHaveBeenCalledTimes(1);
  const old=fixture({brokerage:true,live:false});expect((await old.server(req('commerciele-afspraken',{actie:'lezen',objectId,after:null}))).status).toBe(401);expect(old.readDb.query).not.toHaveBeenCalled();
 });
 it('reader-only production candidate accepts scoped reads but denies all registrations without a writer port',async()=>{
  const x=fixture({brokerage:true,readOnly:true});
  const read=await x.server(req('commerciele-afspraken',{actie:'lezen',objectId,after:null}));expect(read.status).toBe(200);
  const cmd={actie:'registreren',objectId,streamId:null,payerId:relatieId,side:'verkoper',expectedRevision:0,payload:{status:'concept',basis_kind:'vast_bedrag',basis_cents:null,basis_description:'Test',rate_bp:null,fixed_cents:10000,bito_share_bp:10000,partner_allocations:[],bid_id:null,deal_id:null,exact_terms:null,evidence_reference:null,change_reason:'Nieuw'}};
  expect((await x.server(req('commerciele-afspraken',cmd))).status).toBe(403);
  expect(x.writeDb.query).not.toHaveBeenCalled();
  expect(x.events.filter(e=>e.port.startsWith('brokerage')).map(e=>e.sql)).toEqual([BROKERAGE_SQL.list]);
  expect((await x.server(req('publicatie',{actie:'lezen',objectId}))).status).toBe(200);
 });
 it('isolated role candidate uses verified session, strict concept command and independent readback',async()=>{
  const read={actie:'lezen',objectId},cmd={actie:'concept_registreren',objectId,expectedRevision:0,proposedSide:'koper',sellerId:relatieId,changeReason:'Kosteloze publicatie'};
  const base=fixture();expect((await base.server(req('bemiddelingsrol',read))).status).toBe(404);
  const x=fixture({roleDraft:true});expect((await x.server(req('publicatie',read))).status).toBe(404);
  expect((await x.server(req('bemiddelingsrol',read))).status).toBe(200);
  const saved=await x.server(req('bemiddelingsrol',cmd));expect(saved.status).toBe(200);expect(await saved.json()).toMatchObject({revision:1,status:'concept',proposedSide:'koper'});
  expect(x.roleWrite.query).toHaveBeenCalledExactlyOnceWith(ROLE_SESSION_SQL.append,[actor,session,objectId,0,'koper',relatieId,cmd.changeReason]);
  expect(x.roleRead.query).toHaveBeenLastCalledWith(ROLE_SESSION_SQL.read,[actor,session,objectId]);
  for(const p of [{sessionId:applicant},{actor:applicant},{status:'bevestigd'},{proposedSide:'beide'}])expect((await x.server(req('bemiddelingsrol',{...cmd,...p}))).status).toBe(400);
  expect(x.roleWrite.query).toHaveBeenCalledTimes(1);
  const revoked=fixture({roleDraft:true,live:false});expect((await revoked.server(req('bemiddelingsrol',cmd))).status).toBe(401);expect(revoked.roleWrite.query).not.toHaveBeenCalled();
  const ro=fixture({roleDraft:true,readOnly:true});expect((await ro.server(req('bemiddelingsrol',cmd))).status).toBe(403);expect(ro.roleWrite.query).not.toHaveBeenCalled();
  const stale=fixture({roleDraft:true,staleRole:true});expect((await stale.server(req('bemiddelingsrol',cmd))).status).toBe(503);expect(stale.roleWrite.query).toHaveBeenCalledTimes(1);
  const shared=fixture({roleDraft:true,sharedRole:true});expect((await shared.server(req('bemiddelingsrol',read))).status).toBe(503);expect(shared.roleRead.query).not.toHaveBeenCalled();
 });
 it('closed production entry and proof credentials cannot initialize runtime',async()=>{
  expect((await makeProductionCrmEntry({...env,BITO_CONNECT_INTERNAL_ENABLED:'true'})(req('accounts',{actie:'lezen',cursor:null}))).status).toBe(503);
  expect(()=>makeReviewedInternalRuntime({...env,BITO_CONNECT_INTERNAL_PROOF_PASSWORDS:'synthetic'},identity,()=>{throw Error('no db');},true)).toThrow();
  expect(()=>makeReviewedInternalRuntime(env,identity,()=>{throw Error('no db');},false)).toThrow();
  expect(provider.create).not.toHaveBeenCalled();
 });
});

import {OPERATOR_PROFILE_SQL} from '../portal-server/production-operator-profile-queries.mjs';
it('uses only the existing legal transport for a separately scoped profile candidate, with real session verification and readback',async()=>{
 const fields={legalName:'Fictieve Exploitant BV',place:'Teststad',address:'Teststraat 1',kvk:'12345678',contact:'contact@example.invalid',privacyContact:'privacy@example.invalid'};
 let profile:Record<string,unknown>|null=null;
 const events:{port:string;sql:string;values:readonly (string|number|boolean|null)[]}[]=[];
 const dbs=Object.fromEntries(INTERNAL_HTTP_PORTS.map(port=>[port,{query:vi.fn(async(sql:string,values:readonly (string|number|boolean|null)[])=>{
  assertInternalProductionQuery(port,sql,values,'durable-v2');events.push({port,sql,values});
  if(sql===INTERNAL_BUDGET_SQL||sql===CRM_LIVE_SESSION_SQL)return {rows:[{allowed:true}]};
  expect(values.slice(0,2)).toEqual([actor,session]);
  if(sql===OPERATOR_PROFILE_SQL.append)profile={...JSON.parse(String(values[3])),revision:Number(values[2])+1};
  else expect(sql).toBe(OPERATOR_PROFILE_SQL.read);
  return {rows:[{result:{status:'concept_only',profile}}]};
 })}])) as InternalHttpDbs;
 const server=makeReviewedInternalRuntime(env,identity,()=>dbs,true,'durable-v2',undefined,undefined,true);
 expect(OPERATOR_PROFILE_PRODUCTION_APPROVED).toBe(true);
 expect((await server(req('templates',{actie:'lezen',key:'platform_nda_nl'}))).status).toBe(404);
 expect(events).toHaveLength(0);
 expect((await server(req('bedrijfsconcept',{actie:'goedkeuren'}))).status).toBe(400);
 expect(events.every(e=>e.port==='account'||e.port==='internalBudget')).toBe(true);
 const response=await server(req('bedrijfsconcept',{actie:'concept_opslaan',expectedRevision:0,fields,bevestigd:true}));
 expect(response.status).toBe(200);expect(await response.json()).toEqual({status:'concept_only',profile:{...fields,revision:1}});
 expect(events.filter(e=>e.port==='legal').map(e=>e.sql)).toEqual([OPERATOR_PROFILE_SQL.append,OPERATOR_PROFILE_SQL.read]);
 expect(()=>makeReviewedInternalRuntime(env,identity,()=>dbs,true,'legacy',undefined,undefined,true)).toThrow();
});

it('does not open the production profile endpoint without a pinned production deployment and explicit flag',async()=>{
 const entry=makeProductionCrmEntry({...env,BITO_CONNECT_INTERNAL_ENABLED:'true',BITO_CONNECT_INTERNAL_OPERATOR_PROFILE_ENABLED:'true'});
 expect((await entry(req('bedrijfsconcept',{actie:'lezen'}))).status).toBe(503);
 expect(provider.create).not.toHaveBeenCalled();
});
