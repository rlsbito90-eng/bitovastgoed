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
