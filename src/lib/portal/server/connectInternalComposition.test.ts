// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {INTERNAL_HTTP_PORTS,INTERNAL_BUDGET_SQL,assertInternalHttpPorts,maakCompleteFreshInternalComposition,type InternalHttpDbs} from './connectInternalComposition';
const origin='https://crm.example.invalid';
const config={enabled:true,crmOrigin:origin,sellerOrigin:'https://seller.example.invalid',crmProjectRef:'abcdefghijklmnopqrst',externalProjectRef:'zyxwvutsrqponmlkjihg',crmPublishableKey:'sb_publishable_synthetic_test'};
const ports=()=>Object.fromEntries(INTERNAL_HTTP_PORTS.map(k=>[k,{query:vi.fn(async()=>({rows:[{allowed:false}]}))}])) as InternalHttpDbs;
const req=(path:string,method='POST',requestOrigin=origin,token='',base=origin)=>new Request(base+path,{method,headers:{Origin:requestOrigin,Authorization:token}});
describe('internal-only CRM composition',()=>{
 it('requires seven separate ports including a dedicated CRM-only budget',()=>{
  const dbs=ports();
  expect(()=>assertInternalHttpPorts(dbs)).not.toThrow();
  expect(()=>assertInternalHttpPorts({...dbs,internalBudget:dbs.account})).toThrow();
  expect(()=>assertInternalHttpPorts({...dbs,seller:dbs.account} as InternalHttpDbs)).toThrow();
  const {internalBudget,...missing}=dbs;
  expect(()=>assertInternalHttpPorts(missing as InternalHttpDbs)).toThrow();
 });
 it('disabled composition never creates transports or calls a provider',async()=>{
  const deps={createDbs:vi.fn(ports),lookupApplicant:vi.fn(async()=>null),trustedClientKey:vi.fn(async()=>null)};
  const server=maakCompleteFreshInternalComposition({...config,enabled:false},deps);
  const r=await server(req('/api/internal/connect/accounts','POST',origin,'Bearer a.b.c'));
  expect(r.status).toBe(503);expect(r.headers.get('Cache-Control')).toBe('private, no-store');
  for(const fn of Object.values(deps))expect(fn).not.toHaveBeenCalled();
 });
 it('rejects external, unknown, foreign-origin and malformed requests before creating transports',async()=>{
  const deps={createDbs:vi.fn(ports),lookupApplicant:vi.fn(async()=>null),trustedClientKey:vi.fn(async()=>null)};
  const server=maakCompleteFreshInternalComposition(config,deps);
  for(const p of ['/api/portal/aanbod','/api/verkoper/mandaat','/api/internal/connect/unknown','/api/internal/connect/accounts?x=1'])expect((await server(req(p))).status).toBe(404);
  expect((await server(req('/api/internal/connect/accounts','POST',origin,'','https://other.invalid'))).status).toBe(404);
  expect((await server(req('/api/internal/connect/accounts','GET'))).status).toBe(405);
  expect((await server(req('/api/internal/connect/accounts','POST','https://other.invalid'))).status).toBe(403);
  expect((await server(req('/api/internal/connect/accounts'))).status).toBe(401);
  for(const fn of Object.values(deps))expect(fn).not.toHaveBeenCalled();
 });
 it('fails closed without trusted ingress and uses only the CRM-specific budget function',async()=>{
  const dbs=ports(),key=vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce('a'.repeat(64));
  const server=maakCompleteFreshInternalComposition(config,{createDbs:()=>dbs,lookupApplicant:async()=>null,trustedClientKey:key});
  const request=()=>req('/api/internal/connect/accounts','POST',origin,'Bearer a.b.c');
  expect((await server(request())).status).toBe(429);
  expect(dbs.internalBudget.query).not.toHaveBeenCalled();
  expect((await server(request())).status).toBe(429);
  expect(dbs.internalBudget.query).toHaveBeenCalledWith(INTERNAL_BUDGET_SQL,['a'.repeat(64)]);
  for(const name of INTERNAL_HTTP_PORTS.filter(x=>x!=='internalBudget'))expect(dbs[name].query).not.toHaveBeenCalled();
 });
});

import {maakInternalPublicationHttp} from './internalPublicationHttp';
import type {TemplateCommand} from '../agreementTemplateClient';

describe('closed legal concept-only HTTP release',()=>{
 it('permits reads and concept saves, rejects review, approval and official release before any legal port call',async()=>{
  const actor='20000000-0000-4000-8000-000000000001';
  const snapshotId='20000000-0000-4000-8000-000000000002';
  const internalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',externalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
  const key='platform_nda_nl';
  const draft={key,kind:'platform_nda' as const,language:'nl' as const,title:'Fictief',text:'Fictieve overeenkomst',revision:1};
  const templates=vi.fn(async(_actor:string,c:TemplateCommand)=>({key:c.key,concept:draft,beoordeeld:false,laatsteVersie:null}));
  const documents=vi.fn(async()=>({key,items:[]}));
  const handler=maakInternalPublicationHttp({origin,internalIssuer,externalIssuer,legalConceptOnly:true,verify:async()=>({issuer:internalIssuer,subject:actor,emailVerified:true}),allowRequest:async()=>true,templates,documents,execute:async()=>{throw Error('Unexpected publicatie');}});
  const post=(path:string,body:unknown)=>handler(new Request(origin+'/api/internal/connect/'+path,{method:'POST',headers:{Origin:origin,Authorization:'Bearer a.b.c','Content-Type':'application/json'},body:JSON.stringify(body)}));
  for(const cmd of [{actie:'beoordeling_registreren',key,expectedRevision:1,reviewer:'Fictief',reviewReference:'Fictief'},{actie:'goedkeuren',key,expectedRevision:1}]){
   const r=await post('templates',cmd);expect(r.status).toBe(403);expect(r.headers.get('Cache-Control')).toContain('no-store');
  }
  expect((await post('documenten',{actie:'vrijgeven',key,expectedRevision:1,snapshotId,expectedReleaseId:null,bevestigd:true})).status).toBe(403);
  expect(templates).not.toHaveBeenCalled();expect(documents).not.toHaveBeenCalled();
  expect((await post('templates',{actie:'lezen',key})).status).toBe(200);
  const {revision,...fields}=draft;
  expect((await post('templates',{actie:'opslaan',expectedRevision:0,...fields})).status).toBe(200);
  expect((await post('documenten',{actie:'historie',key})).status).toBe(200);
  expect(templates).toHaveBeenCalledTimes(2);expect(documents).toHaveBeenCalledTimes(1);
 });
});

import {maakOperatorProfileReviewPort,OPERATOR_REVIEW_SQL} from './legalDraftBundleOperatorReviewPort';
import {maakOperatorProfileReviewClient} from '../legalDraftBundleOperatorReviewClient';
import {saveOperatorConcept,type OperatorWorkspace} from '../legalDraftBundleOperatorProfile';
import type {VerifiedUser} from './identityVerifier';

describe('isolated operator profile HTTP and SQL transport',()=>{
 const actor='20000000-0000-4000-8000-000000000001',session='20000000-0000-4000-8000-000000000091';
 const internalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',externalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
 const fields={legalName:'Fictieve Exploitant BV',place:'Teststad',address:'Teststraat 1',kvk:'12345678',contact:'contact@example.invalid',privacyContact:'privacy@example.invalid'};
 const path='/api/internal/connect/bedrijfsconcept';
 const valid:VerifiedUser={issuer:internalIssuer,subject:actor,emailVerified:true,sessionId:session};
 const cmd={actie:'concept_opslaan',expectedRevision:0,fields,bevestigd:true};
 function fixture(){
  let stored:OperatorWorkspace={status:'concept_only',profile:null};
  const readDb={query:vi.fn(async()=>({rows:[{result:stored}]}))};
  const writeDb={query:vi.fn(async(_sql:string,v:readonly (string|number|boolean|null)[])=>{
   stored={status:'concept_only',profile:{...JSON.parse(String(v[3])),revision:Number(v[2])+1}};
   return {rows:[{result:stored}]};
  })};
  const operatorReview=vi.fn(maakOperatorProfileReviewPort({origin,readDb,writeDb}));
  return {readDb,writeDb,operatorReview};
 }
 function handler(operatorReview:ReturnType<typeof fixture>['operatorReview']|undefined,identity:VerifiedUser|null=valid,base=origin){
  return maakInternalPublicationHttp({origin:base,internalIssuer,externalIssuer,operatorReview,verify:async()=>identity,allowRequest:async()=>true,execute:async()=>{throw Error('Unexpected publicatie');}});
 }
 function post(body:unknown,base=origin,requestOrigin=base,token='Bearer a.b.c'){
  return new Request(base+path,{method:'POST',headers:{Origin:requestOrigin,Authorization:token,'Content-Type':'application/json'},body:JSON.stringify(body)});
 }
 it('runs exact session-bound read, append and independent readback through the review HTTP client',async()=>{
  const {readDb,writeDb,operatorReview}=fixture();
  const http=handler(operatorReview);
  const send=vi.fn<typeof fetch>(async(input,init)=>http(new Request(input,{...init,headers:{...init?.headers,Origin:origin}})));
  const client=maakOperatorProfileReviewClient(origin,async()=> 'a.b.c',send);
  const signal=new AbortController().signal;
  expect(await client({actie:'lezen'},signal)).toEqual({status:'concept_only',profile:null});
  const result=await saveOperatorConcept(client,0,fields,signal);
  expect(result).toEqual({status:'concept_only',profile:{...fields,revision:1}});
  expect(writeDb.query).toHaveBeenCalledExactlyOnceWith(OPERATOR_REVIEW_SQL.append,[actor,session,0,JSON.stringify(fields),true]);
  expect(readDb.query).toHaveBeenCalledTimes(3);
  expect(readDb.query.mock.calls.every(c=>JSON.stringify(c)===JSON.stringify([OPERATOR_REVIEW_SQL.read,[actor,session]]))).toBe(true);
  expect(send.mock.calls.every(([url,init])=>url===origin+path&&init?.credentials==='omit'&&init?.cache==='no-store'&&init?.redirect==='error')).toBe(true);
 });
 it('denies live and unconfigured routes, invalid session/issuer and client-supplied identity before database access',async()=>{
  const {operatorReview,readDb,writeDb}=fixture();
  expect((await handler(undefined)(post({actie:'lezen'}))).status).toBe(404);
  expect((await handler(operatorReview,valid,'https://bitovastgoed.vercel.app')(post({actie:'lezen'},'https://bitovastgoed.vercel.app'))).status).toBe(404);
  expect(()=>maakOperatorProfileReviewClient('https://bitovastgoed.vercel.app',async()=> 'a.b.c')).toThrow();
  for(const identity of [null,{...valid,sessionId:undefined},{...valid,sessionId:'invalid'},{...valid,issuer:externalIssuer}]){
   expect((await handler(operatorReview,identity)(post({actie:'lezen'}))).status).toBe(401);
  }
  expect((await handler(operatorReview)(post({...cmd,actor,sessionId:session}))).status).toBe(400);
  expect((await handler(operatorReview)(post({...cmd,bevestigd:false}))).status).toBe(400);
  expect((await handler(operatorReview)(post({actie:'goedkeuren'}))).status).toBe(400);
  expect((await handler(operatorReview)(post({actie:'lezen'},origin,'https://other.invalid'))).status).toBe(403);
  expect(operatorReview).not.toHaveBeenCalled();expect(readDb.query).not.toHaveBeenCalled();expect(writeDb.query).not.toHaveBeenCalled();
 });
 it('rejects shared ports, read-only writes and failed independent confirmation without retry',async()=>{
  const readDb={query:vi.fn(async()=>({rows:[{result:{status:'concept_only',profile:null}}]}))};
  const writeDb={query:vi.fn(async()=>({rows:[{result:{status:'concept_only',profile:{...fields,revision:1}}}]}))};
  expect(()=>maakOperatorProfileReviewPort({origin,readDb,writeDb:readDb})).toThrow();
  const ro=maakOperatorProfileReviewPort({origin,readDb});
  await expect(ro(actor,session,cmd as any)).rejects.toMatchObject({code:'42501'});
  const rw=maakOperatorProfileReviewPort({origin,readDb,writeDb});
  await expect(rw(actor,session,cmd as any)).rejects.toThrow();
  expect(writeDb.query).toHaveBeenCalledTimes(1);expect(readDb.query).toHaveBeenCalledTimes(1);
 });
 it('keeps composition closed without opt-in and rejects production or reused ports',async()=>{
  const dbs=ports(),{readDb,writeDb}=fixture();
  const deps={createDbs:()=>dbs,lookupApplicant:async()=>null,trustedClientKey:async()=>null};
  expect((await maakCompleteFreshInternalComposition(config,deps)(post({actie:'lezen'}))).status).toBe(404);
  expect(()=>maakCompleteFreshInternalComposition({...config,crmOrigin:'https://bitovastgoed.vercel.app'},{...deps,operatorReview:{readDb,writeDb}})).toThrow();
  const shared=maakCompleteFreshInternalComposition(config,{...deps,operatorReview:{readDb:dbs.legal,writeDb}});
  expect((await shared(post({actie:'lezen'}))).status).toBe(503);
  expect(writeDb.query).not.toHaveBeenCalled();
 });
});
