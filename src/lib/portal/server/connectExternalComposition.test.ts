// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {EXTERNAL_HTTP_PORTS,assertExternalHttpPorts,maakCompleteFreshExternalComposition,type ExternalHttpDbs} from './connectExternalComposition';
import {makeProductionExternalServer} from '../../../../connect-hosting/production-server';
import {maakProductionActivationCheck,PRODUCTION_ACTIVATION_SQL} from './productionActivation';
const origin='https://connect.example.invalid';
const config={crmProjectRef:'abcdefghijklmnopqrst',externalProjectRef:'zyxwvutsrqponmlkjihg',crmOrigin:'https://crm.example.invalid',portalOrigin:origin,externalPublishableKey:'sb_publishable_synthetic_test',externalSecret:'sb_secret_synthetic_test'};
const ports=()=>Object.fromEntries(EXTERNAL_HTTP_PORTS.map(k=>[k,{query:vi.fn(async()=>{throw Error('No database should be called')})}])) as ExternalHttpDbs;
const req=(path:string,method='POST',requestOrigin=origin)=>new Request(origin+path,{method,headers:{Origin:requestOrigin}});
describe('external-only Connect assembly',()=>{
 it('requires exact eleven distinct ports, never internal CRM administration or workers',()=>{
  const dbs=ports();
  expect(()=>assertExternalHttpPorts(dbs)).not.toThrow();
  expect(()=>assertExternalHttpPorts({...dbs,account:dbs.status} as ExternalHttpDbs)).toThrow();
  expect(()=>assertExternalHttpPorts({...dbs,live:dbs.status})).toThrow();
  const {seller,...missing}=dbs;
  expect(()=>assertExternalHttpPorts(missing as ExternalHttpDbs)).toThrow();
 });
 it('rejects internal routes, invalid origin/method and missing credentials without queries',async()=>{
  const dbs=ports(),key=vi.fn(async()=>null);
  const handle=maakCompleteFreshExternalComposition(config,dbs,key);
  for(const path of ['/api/internal/connect/accounts','/api/internal/connect/publicatie','/api/internal/connect/relatieakkoorden','/api/portal/unknown'])expect((await handle(req(path))).status).toBe(404);
  expect((await handle(req('/api/portal/aanbod','GET'))).status).toBe(405);
  expect((await handle(req('/api/portal/account/status','POST','https://other.invalid'))).status).toBe(403);
  for(const path of ['/api/portal/account/status','/api/portal/aanbod','/api/portal/voorwaarden','/api/portal/akkoorden/registratie','/api/portal/akkoorden/historie','/api/verkoper/mandaat'])expect((await handle(req(path))).status).toBe(401);
  expect(key).not.toHaveBeenCalled();
  for(const db of Object.values(dbs))expect(db.query).not.toHaveBeenCalled();
 });
 it('production entry never creates a connection or consults the gate before approval',async()=>{
  const createActivationDb=vi.fn(()=>({query:vi.fn(async()=>({rows:[{allowed:true}]}))})),createDbs=vi.fn(ports),trustedClientKey=vi.fn(async()=>null);
  const server=makeProductionExternalServer({env:{BITO_CONNECT_PRODUCTION_ENABLED:'true'},createActivationDb,createDbs,trustedClientKey});
  const response=await server(req('/api/portal/account/status'));
  expect(response.status).toBe(503);
  expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  expect(createActivationDb).not.toHaveBeenCalled();expect(createDbs).not.toHaveBeenCalled();expect(trustedClientKey).not.toHaveBeenCalled();
 });
});

describe('authoritative production activation',()=>{
 it('queries the exact issuer every time and never caches approval',async()=>{
  const query=vi.fn().mockResolvedValueOnce({rows:[{allowed:true}]}).mockResolvedValueOnce({rows:[{allowed:false}]}).mockRejectedValueOnce(Error('unavailable')).mockResolvedValueOnce({rows:[{allowed:'true'}]}).mockResolvedValueOnce({rows:[{allowed:true,extra:true}]}).mockResolvedValueOnce({rows:[]});
  const gate=maakProductionActivationCheck({query},config.externalProjectRef);
  expect(await gate()).toBe(true);
  for(let i=0;i<5;i++)expect(await gate()).toBe(false);
  expect(query).toHaveBeenCalledTimes(6);
  for(const args of query.mock.calls)expect(args).toEqual([PRODUCTION_ACTIVATION_SQL,['https://'+config.externalProjectRef+'.supabase.co/auth/v1']]);
 });
});
