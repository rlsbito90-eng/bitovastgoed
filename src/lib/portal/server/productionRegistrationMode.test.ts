// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {readProductionRegistrationMode} from './productionRegistrationMode';
import {leesPortalBrowserConfig} from '../portalConfig';
const issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
const subject='de000000-0000-4000-8000-000000000001';
const identity={issuer,subject,emailVerified:true};
const regular={BITO_CONNECT_PRODUCTION_REGISTRATION_MODE:'regular',BITO_CONNECT_PRODUCTION_SELLER_WORKSPACE_ENABLED:'true'};
describe('regular production registration release',()=>{
 it('permits verified identities to request access but never invents CRM or publication approval',()=>{
  const mode=readProductionRegistrationMode(regular,issuer)!;
  expect(mode.kind).toBe('regular');
  for(const scope of [mode.investor,mode.seller]){
   expect(scope?.allows(identity)).toBe(true);
   expect(scope?.allows({...identity,emailVerified:false})).toBe(false);
   expect(scope?.allows({...identity,subject:'bad'})).toBe(false);
   expect(scope?.allows({...identity,issuer:'https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1'})).toBe(false);
  }
  expect(readProductionRegistrationMode({...regular,BITO_CONNECT_PRODUCTION_SELLER_WORKSPACE_ENABLED:'false'},issuer)?.seller).toBeNull();
 });
 it('never falls back from an invalid restricted pilot or a mixed release manifest',()=>{
  expect(readProductionRegistrationMode({},issuer)).toBeNull();
  expect(readProductionRegistrationMode({BITO_CONNECT_PRODUCTION_REGISTRATION_MODE:'invalid'},issuer)).toBeNull();
  expect(readProductionRegistrationMode({...regular,BITO_CONNECT_PRODUCTION_PILOT_ENABLED:'true'},issuer)).toBeNull();
  expect(readProductionRegistrationMode({...regular,BITO_CONNECT_PRODUCTION_SELLER_SUBJECTS:'[]'},issuer)).toBeNull();
 });
 it('does not project regular browser registration without the approved legal configuration',()=>{
  const config={VITE_PORTAL_ENABLED:'true',VITE_PORTAL_AUTH_URL:'https://abcdefghijklmnopqrst.supabase.co',PORTAL_INTERNAL_AUTH_URL:'https://zyxwvutsrqponmlkjihg.supabase.co',VITE_PORTAL_AUTH_PUBLISHABLE_KEY:'sb_publishable_test',VITE_CONNECT_REGULAR_REGISTRATION_ENABLED:'true'};
  expect(leesPortalBrowserConfig(config)).toBeNull();
  const documents={terms:{releaseId:subject,version:1,hash:'a'.repeat(64),title:'Voorwaarden',text:'Voorwaarden'},privacy:{releaseId:'de000000-0000-4000-8000-000000000002',version:1,hash:'b'.repeat(64),title:'Privacy',text:'Privacy'}};
  expect(leesPortalBrowserConfig({...config,VITE_CONNECT_PILOT_LEGAL_ENABLED:'true',VITE_CONNECT_VERSIONED_TERMS_ENABLED:'true',VITE_CONNECT_ONBOARDING_NDA_ENABLED:'true',VITE_CONNECT_PILOT_LEGAL_DOCUMENTS:JSON.stringify(documents)})?.regularRegistration).toBe(true);
 });
});
