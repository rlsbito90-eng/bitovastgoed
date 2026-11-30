// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {assertConnectStagingTargets,type ConnectStagingConfig} from './connectStagingComposition';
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
