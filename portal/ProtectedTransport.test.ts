// @vitest-environment node
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {maakPortalAuth} from './authClient';
import {downloadAgreementPdf} from './receiptContract';
const getSession=vi.hoisted(()=>vi.fn());
vi.mock('@supabase/supabase-js',()=>({createClient:()=>({auth:{getSession}})}));
const origin='https://connect.bitovastgoed.nl';
const mockToken='test-token-not-a-real-credential';
const config={authUrl:'https://abcdefghijklmnopqrst.supabase.co',publishableKey:'sb_publishable_test',canonicalOrigin:origin,sellerWorkspace:true};
const send=vi.fn();
beforeEach(()=>{
 vi.clearAllMocks();
 vi.stubGlobal('window',{location:{origin}});
 vi.stubGlobal('__BITO_CONNECT_CONFIG__',config);
 vi.stubGlobal('fetch',send);
 getSession.mockResolvedValue({data:{session:{access_token:mockToken}},error:null});
});
afterEach(()=>vi.unstubAllGlobals());
function check(path:string,credentials:RequestCredentials='same-origin'){
 const [target,init]=send.mock.calls.at(-1)! as [string,RequestInit];
 expect(target).toBe(path);expect(init.method).toBe('POST');
 expect(init.credentials).toBe(credentials);expect(init.redirect).toBe('error');expect(init.cache).toBe('no-store');
 expect(new Headers(init.headers).get('Authorization')).toBe('Bearer '+mockToken);
}
describe('protected external browser transport',()=>{
 it('preserves same-origin Vercel authentication while checking the actual account bearer',async()=>{
  send.mockResolvedValueOnce(Response.json({ok:true,status:'in_beoordeling',toegang:false}));
  expect(await maakPortalAuth()!.status()).toEqual({status:'in_beoordeling',toegang:false});
  check('/api/portal/account/status');
 });
 it('keeps bearer and same-origin credentials on the seller dashboard',async()=>{
  send.mockResolvedValueOnce(Response.json({items:[]}));
  expect(await maakPortalAuth()!.seller!.dashboard()).toEqual({items:[]});
  check('/api/verkoper/dashboard');
 });
 it('never sends an account status request without an application session',async()=>{
  getSession.mockResolvedValueOnce({data:{session:null},error:null});
  expect(await maakPortalAuth()!.status()).toBeNull();expect(send).not.toHaveBeenCalled();
 });
 it('rejects a foreign canonical origin and a denied response',async()=>{
  vi.stubGlobal('window',{location:{origin:'https://foreign.example.invalid'}});
  expect(maakPortalAuth()).toBeNull();
  vi.stubGlobal('window',{location:{origin}});
  send.mockResolvedValueOnce(new Response('',{status:403}));
  await expect(maakPortalAuth()!.status()).rejects.toThrow();check('/api/portal/account/status');
 });
 it('preserves external PDF credentials without changing internal or foreign PDF requests',async()=>{
  for(const path of ['/api/portal/akkoorden/registratie-pdf','/api/portal/akkoorden/platform-pdf','/api/portal/akkoorden/bewijs-pdf','/api/internal/connect/relatieakkoord-pdf','https://foreign.example.invalid/api/portal/akkoorden/bewijs-pdf']){
   send.mockResolvedValueOnce(new Response('',{status:403}));
   await expect(downloadAgreementPdf(mockToken,path,{},'test.pdf',send as typeof fetch)).rejects.toThrow();
   check(path,path.startsWith('/api/portal/')?'same-origin':'omit');
  }
 });
 it('keeps all reviewed portaal clients same-origin, no-store and redirect-rejecting',()=>{
  const counts={"authClient.ts":1,"aanbodClient.ts":3,"versionedTermsContract.ts":1,"receiptContract.ts":2,"onboardingContract.ts":1,"preferenceContract.ts":1,"sellerLegalContract.ts":1,"sellerDashboardClient.ts":3,"sellerIntakeContract.ts":1,"sellerIntakeFileContract.ts":2,"sellerConversationContract.ts":1,"pilotLegalContract.ts":1,"agreementContract.ts":1,"mandateLinkContract.ts":1};
  for(const [name,count] of Object.entries(counts)){
   const source=readFileSync(new URL(name,import.meta.url),'utf8');
   const expected=name==='receiptContract.ts'?count-1:count;
   expect(source.match(/credentials:'same-origin'/g)?.length??0,name).toBe(expected);
   expect(source.match(/credentials:'omit'/g)?.length??0,name).toBe(0);
   expect(source.match(/redirect:'error'/g)?.length??0,name).toBe(count);
   expect(source.match(/cache:'no-store'/g)?.length??0,name).toBe(count);
  }
 });
});
