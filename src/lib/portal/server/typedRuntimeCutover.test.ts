// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakInternalPublicationHttp} from './internalPublicationHttp';
import {maakTypedRuntimePort} from './typedRuntimePort';
import {APPROVED_PRODUCTION_IDENTITY as target} from '../../../../portal-server/production-boundary.mjs';
import {TYPED_RUNTIME_SQL} from '../../../../portal-server/production-typed-runtime-queries.mjs';
import {TYPED_RUNTIME_MODE_HEADER,type TypedRuntimeMode} from '../typedObjectConfigReview';
import {maakConnectPublicatieClient} from '../connectPublicatieClient';
const actor='20000000-0000-4000-8000-000000000001',session='20000000-0000-4000-8000-000000000002',objectId='20000000-0000-4000-8000-000000000003',publicationId='20000000-0000-4000-8000-000000000004';
const origin=target.crmOrigin,internalIssuer='https://'+target.crmProjectRef+'.supabase.co/auth/v1',externalIssuer='https://'+target.externalProjectRef+'.supabase.co/auth/v1';
const w={ok:true,objectId,concept:null,relatieOpties:[],accountOpties:[]};
const req=(path:string,cmd:unknown)=>new Request(origin+'/api/internal/connect/'+path,{method:'POST',headers:{Origin:origin,Authorization:'Bearer fixture','Content-Type':'application/json'},body:JSON.stringify(cmd)});
const old={installed:false,executable:false,legacy_execute:true,implementation_installed:false,implementation_execute:false};
const installedLegal={...old,installed:true,executable:true,legacy_execute:false};
const installedPublication={...old,installed:true,executable:true,implementation_installed:true};
function fixture(mode:TypedRuntimeMode,sessionId:string|undefined=session){
 const execute=vi.fn(async()=>w),typedPublication=vi.fn(async()=>w),objectConfig=vi.fn(async()=>{throw Error('legacy config used');}),typedObjectConfigReview=vi.fn(async()=>{throw Object.assign(Error('role_confirmation_required'),{code:'42501'});});
 const handler=maakInternalPublicationHttp({origin,internalIssuer,externalIssuer,allowRequest:async()=>true,verify:async()=>({issuer:internalIssuer,subject:actor,sessionId,emailVerified:true}),legalConceptOnly:true,typedRuntimeProduction:true,typedRuntimeMode:async()=>mode,execute,typedPublication,objectConfig,typedObjectConfigReview});
 return {handler,execute,typedPublication,objectConfig,typedObjectConfigReview};
}
describe('coordinated internal cutover',()=>{
 it('before database installation, existing ordinary CRM concept remains accessible but publication is blocked',async()=>{
  const f=fixture('voorbereiding');
  const r=await f.handler(req('publicatie',{actie:'lezen',objectId}));
  expect(r.status).toBe(200);expect(r.headers.get(TYPED_RUNTIME_MODE_HEADER)).toBe('voorbereiding');
  expect(f.execute).toHaveBeenCalledWith(actor,{actie:'lezen',objectId});
  expect((await f.handler(req('publicatie',{actie:'aanmaken',objectId}))).status).toBe(200);
  expect((await f.handler(req('publicatie',{actie:'publiceren',objectId,id:publicationId,expectedRevision:1,expectedConfigRevision:1}))).status).toBe(409);
  expect(f.typedPublication).not.toHaveBeenCalled();
 });
 it('after complete install uses exact session-bound route and reports actionable legal blockers',async()=>{
  const f=fixture('typed_v1');
  const r=await f.handler(req('publicatie',{actie:'lezen',objectId}));
  expect(r.status).toBe(200);expect(r.headers.get(TYPED_RUNTIME_MODE_HEADER)).toBe('typed_v1');
  expect(f.typedPublication).toHaveBeenCalledWith(actor,session,{actie:'lezen',objectId});
  expect(f.execute).not.toHaveBeenCalled();
  const c=await f.handler(req('objectvoorwaarden',{actie:'lezen',objectId,publicationId}));
  expect(c.status).toBe(409);expect(await c.json()).toEqual({ok:false,reason:'rol'});
  expect(f.typedObjectConfigReview).toHaveBeenCalledWith(actor,session,{actie:'lezen',objectId,publicationId});
  expect(f.objectConfig).not.toHaveBeenCalled();
 });
 it('partial install blocks sensitive writes and never falls back to legacy conditions',async()=>{
  const f=fixture('geblokkeerd');
  expect((await f.handler(req('publicatie',{actie:'lezen',objectId}))).headers.get(TYPED_RUNTIME_MODE_HEADER)).toBe('geblokkeerd');
  expect((await f.handler(req('publicatie',{actie:'aanmaken',objectId}))).status).toBe(200);
  expect((await f.handler(req('objectvoorwaarden',{actie:'lezen',objectId,publicationId}))).status).toBe(503);
  expect((await f.handler(req('publicatie',{actie:'publiceren',objectId,id:publicationId,expectedRevision:1,expectedConfigRevision:1}))).status).toBe(409);
  expect(f.typedPublication).not.toHaveBeenCalled();expect(f.objectConfig).not.toHaveBeenCalled();
 });
 it('browser takes server capability from response rather than build-time review flag',async()=>{
  const f=fixture('typed_v1');
  const send=((_path:string,init:RequestInit)=>{const h=new Headers(init.headers);h.set('Origin',origin);return f.handler(new Request(origin+'/api/internal/connect/publicatie',{...init,headers:h}));}) as typeof fetch;
  const client=maakConnectPublicatieClient(async()=>'fixture',send);
  expect((await client.lees(objectId)).termsMode).toBe('typed_v1');
 });
 it('real port checks only fixed catalog calls and denies partial results or failures',async()=>{
  let l=old,p=old;
  const legal={query:vi.fn(async()=>({rows:[l]}))},pub={query:vi.fn(async()=>({rows:[p]}))};
  const port=maakTypedRuntimePort(legal,pub);
  expect(await port.mode()).toBe('voorbereiding');
  expect(legal.query).toHaveBeenCalledWith(TYPED_RUNTIME_SQL.legalStatus,[]);
  expect(pub.query).toHaveBeenCalledWith(TYPED_RUNTIME_SQL.publicationStatus,[]);
  l=installedLegal;expect(await port.mode()).toBe('geblokkeerd');
  p=installedPublication;expect(await port.mode()).toBe('typed_v1');
  pub.query.mockRejectedValueOnce(Error('unavailable'));expect(await port.mode()).toBe('geblokkeerd');
 });
});