// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {assertConnectStagingTargets,protectConnectAccess,maakLiveCrmAccess,LIVE_ACCESS_SQL,type ConnectStagingConfig} from './connectStagingComposition';
const crm='abcdefghijklmnopqrst',external='zyxwvutsrqponmlkjihg',production='aaaaaaaaaaaaaaaaaaaa',shadow='bbbbbbbbbbbbbbbbbbbb';
const config:ConnectStagingConfig={environment:'staging',enabled:true,origins:{crm:'https://crm-staging.example.invalid',portal:'https://portal-staging.example.invalid',seller:'https://portal-staging.example.invalid'},productionOrigins:['https://crm.example.invalid','https://portal.example.invalid'],crm:{projectRef:crm,publishableKey:'sb_publishable_crm_test'},external:{projectRef:external,publishableKey:'sb_publishable_external_test',serverSecret:'sb_secret_external_test'},databaseProjectRef:crm,reservedProjectRefs:[production,shadow],approvedStagingProjectRefs:[crm,external]};
describe('Connect staging target preflight',()=>{
 it('requires independently allowlisted separate CRM DB/auth and external auth project',()=>{
  expect(assertConnectStagingTargets(config)).toEqual({internalIssuer:'https://'+crm+'.supabase.co/auth/v1',externalIssuer:'https://'+external+'.supabase.co/auth/v1'});
  for(const candidate of [{...config,enabled:false},{...config,databaseProjectRef:external},{...config,databaseProjectRef:production},{...config,approvedStagingProjectRefs:[crm]},{...config,reservedProjectRefs:[crm,production]},{...config,reservedProjectRefs:[external]},{...config,external:{...config.external,projectRef:crm}},{...config,crm:{...config.crm,publishableKey:'sb_secret_test'}},{...config,external:{...config.external,serverSecret:'sb_publishable_test'}}])expect(()=>assertConnectStagingTargets(candidate)).toThrow();
 });
 it('requires dedicated origins, never a listed production origin',()=>{
  expect(()=>assertConnectStagingTargets({...config,origins:{...config.origins,crm:config.productionOrigins[0]}})).toThrow();
  expect(()=>assertConnectStagingTargets({...config,origins:{...config.origins,portal:config.origins.crm}})).toThrow();
 });
});

describe('live access boundary',()=>{
 const issuer='https://'+external+'.supabase.co/auth/v1';
 const identity={issuer,subject:'synthetic-subject',emailVerified:true};
 const request=()=>new Request(config.origins.portal+'/api/portal/aanbod',{method:'POST',headers:{Authorization:'Bearer synthetic'}});
 it('checks current authorization on every request and immediately denies subsequent revoked access',async()=>{
  const handler=vi.fn(async()=>new Response('allowed'));
  const check=vi.fn(async()=>true);
  const verify=vi.fn(async()=>identity);
  const protect=protectConnectAccess(handler,verify,issuer,check);
  expect((await protect(request())).status).toBe(200);
  check.mockResolvedValue(false);
  expect((await protect(request())).status).toBe(403);
  expect(handler).toHaveBeenCalledTimes(1);
  expect(check).toHaveBeenCalledTimes(2);
 });
 it('fails closed on verifier errors, missing identity, wrong issuer and inaccessible CRM',async()=>{
  const handler=vi.fn(async()=>new Response('allowed'));
  const check=vi.fn(async()=>true);
  const verify=vi.fn(async():Promise<typeof identity|null>=>null);
  const protect=protectConnectAccess(handler,verify,issuer,check);
  expect((await protect(request())).status).toBe(401);
  verify.mockResolvedValue({...identity,issuer:'https://'+crm+'.supabase.co/auth/v1'});
  expect((await protect(request())).status).toBe(401);
  verify.mockResolvedValue(identity);check.mockRejectedValue(new Error('private database details'));
  expect((await protect(request())).status).toBe(503);
  expect(handler).not.toHaveBeenCalled();
 });
});

describe('live CRM access adapter',()=>{
 const issuer='https://'+external+'.supabase.co/auth/v1';
 const identity={issuer,subject:'synthetic-subject',emailVerified:true};
 it('uses only current verified provider email and static bound read query',async()=>{
  const db={query:vi.fn(async(_sql:string,_values:readonly string[])=>({rows:[{allowed:true}]}))};
  const lookup=vi.fn(async()=>({...identity,email:' Person@Example.Invalid '}));
  const check=maakLiveCrmAccess(db,issuer,lookup);
  expect(await check(identity)).toBe(true);
  expect(db.query).toHaveBeenCalledWith(LIVE_ACCESS_SQL,[issuer,identity.subject,'person@example.invalid']);
  lookup.mockResolvedValue({...identity,email:'changed@example.invalid'});
  db.query.mockResolvedValue({rows:[{allowed:false}]});
  expect(await check(identity)).toBe(false);
  expect(db.query).toHaveBeenLastCalledWith(LIVE_ACCESS_SQL,[issuer,identity.subject,'changed@example.invalid']);
 });
 it('rejects mismatched identities without a database call',async()=>{
  const db={query:vi.fn(async()=>({rows:[{allowed:true}]}))};
  const lookup=vi.fn(async()=>({...identity,email:'person@example.invalid',subject:'different'}));
  const check=maakLiveCrmAccess(db,issuer,lookup);
  expect(await check(identity)).toBe(false);
  expect(await check({...identity,emailVerified:false})).toBe(false);
  expect(db.query).not.toHaveBeenCalled();
 });
 it('rejects ambiguous database output and never treats strings as approval',async()=>{
  const lookup=async()=>({...identity,email:'person@example.invalid'});
  for(const rows of [[],[{allowed:'true'}],[{allowed:true},{allowed:false}]]){
   const check=maakLiveCrmAccess({query:async()=>({rows})},issuer,lookup);
   await expect(check(identity)).rejects.toThrow();
  }
 });
});

describe('protected request resource boundary',()=>{
 it('rate limits before provider and CRM calls',async()=>{
  const issuer='https://'+external+'.supabase.co/auth/v1';
  const handler=vi.fn(async()=>new Response('allowed'));
  const check=vi.fn(async()=>true);
  const verify=vi.fn(async()=>({issuer,subject:'synthetic',emailVerified:true}));
  const request=new Request(config.origins.portal+'/api/portal/aanbod',{method:'POST',headers:{Authorization:'Bearer synthetic'}});
  const route=protectConnectAccess(handler,verify,issuer,check,async()=>false);
  expect((await route(request)).status).toBe(429);
  expect(verify).not.toHaveBeenCalled();expect(check).not.toHaveBeenCalled();expect(handler).not.toHaveBeenCalled();
 });
});

import {FRESH_HTTP_PORTS,assertFreshHttpPorts,maakCompleteFreshStagingComposition,type FreshHttpDb,type FreshHttpPort} from './connectStagingComposition';
describe('complete fresh-only HTTP composition',()=>{
 const make=()=>FRESH_HTTP_PORTS.reduce((ports,k)=>{ports[k]={query:vi.fn(async()=>({rows:[{allowed:false}]}))};return ports;},{} as Record<FreshHttpPort,FreshHttpDb>);
 it('rejects missing and shared ports before a provider can be used',()=>{
  const dbs=make();expect(()=>assertFreshHttpPorts(dbs)).not.toThrow();
  expect(()=>assertFreshHttpPorts({...dbs,terms:dbs.onboarding})).toThrow();
  const {seller,...rest}=dbs;void seller;expect(()=>assertFreshHttpPorts(rest as typeof dbs)).toThrow();
  expect(()=>maakCompleteFreshStagingComposition({...config,enabled:false},dbs,async()=>null)).toThrow();
 });
 it('constructs all fresh routes, rate limits before external calls and denies wrong origins',async()=>{
  const dbs=make();const router=maakCompleteFreshStagingComposition(config,dbs,async()=> 'a'.repeat(64));
  const req=(url:string,origin:string)=>new Request(url,{method:'POST',headers:{Origin:origin,Authorization:'Bearer synthetic'}});
  expect((await router(req(config.origins.crm+'/api/internal/connect/publicatie',config.origins.crm))).status).toBe(429);
  expect((await router(req(config.origins.portal+'/api/portal/aanbod',config.origins.portal))).status).toBe(429);
  expect((await router(req(config.origins.portal+'/api/internal/connect/publicatie',config.origins.portal))).status).toBe(404);
  expect(dbs.budget.query).toHaveBeenCalledTimes(2);
  for(const k of FRESH_HTTP_PORTS.filter(k=>k!=='budget'))expect(dbs[k].query).not.toHaveBeenCalled();
 });
});
