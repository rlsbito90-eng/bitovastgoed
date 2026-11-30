// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {assertConnectStagingTargets,protectConnectAccess,type ConnectStagingConfig} from './connectStagingComposition';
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
