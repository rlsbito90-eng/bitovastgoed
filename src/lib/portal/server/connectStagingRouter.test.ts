// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakConnectStagingRouter,type StagingHandlers} from './connectStagingRouter';
const crm='https://crm-staging.example.invalid',portal='https://connect-staging.example.invalid',seller='https://seller-staging.example.invalid';
const config={environment:'staging' as const,enabled:true,origins:{crm,portal,seller},productionOrigins:['https://crm.example.invalid','https://connect.example.invalid']};
function req(origin:string,path:string,header=origin,method='POST'){return new Request(origin+path,{method,headers:{Origin:header,Authorization:'Bearer synthetic'}});}
const ok=()=>new Response('{"ok":true}',{headers:{'Content-Type':'application/json','Cache-Control':'public,max-age=3600','Set-Cookie':'should-not-leave=1'}});
describe('staging route boundary',()=>{
 it('dispatches only exact paths on the intended surface and never exposes a legacy approval route',async()=>{
  const internal=vi.fn(async()=>ok()),terms=vi.fn(async()=>ok()),sellerMandate=vi.fn(async()=>ok());
  const route=maakConnectStagingRouter(config,{internal,terms,sellerMandate});
  expect((await route(req(crm,'/api/internal/connect/accounts'))).status).toBe(200);
  expect((await route(req(portal,'/api/portal/akkoorden/registratie'))).status).toBe(200);
  expect((await route(req(seller,'/api/verkoper/mandaat'))).status).toBe(200);
  for(const [o,path] of [[portal,'/api/internal/connect/accounts'],[crm,'/api/portal/akkoorden/platform'],[portal,'/api/verkoper/mandaat'],[crm,'/api/internal/account/review'],[crm,'/api/internal/connect/unknown'],[crm,'/api/internal/connect/accounts?x=1']])expect((await route(req(o,path))).status).toBe(404);
  expect((await route(req(crm,'/api/internal/connect/accounts',portal))).status).toBe(403);
  expect((await route(req(crm,'/api/internal/connect/accounts',crm,'GET'))).status).toBe(405);
  expect(internal).toHaveBeenCalledTimes(1);expect(terms).toHaveBeenCalledTimes(1);expect(sellerMandate).toHaveBeenCalledTimes(1);
 });
 it('fails closed when disabled or handler absent; preserves private downloads and refuses redirects',async()=>{
  const handlers:StagingHandlers={internal:vi.fn(async()=>ok()),brochure:async()=>new Response('%PDF-test',{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="test.pdf"'}}),terms:async()=>Response.redirect('https://outside.example.invalid')};
  const route=maakConnectStagingRouter(config,handlers);
  const out=await route(req(crm,'/api/internal/connect/accounts'));
  expect(out.headers.get('Cache-Control')).toBe('private, no-store');expect(out.headers.has('Set-Cookie')).toBe(false);expect(out.headers.get('Content-Type')).toBe('application/json');
  expect((await route(req(portal,'/api/portal/aanbod/media?id=synthetic'))).status).toBe(503);
  expect((await route(req(portal,'/api/portal/akkoorden/platform'))).status).toBe(503);
  const pdf=await route(req(portal,'/api/portal/aanbod/brochure?id=synthetic'));
  expect(pdf.headers.get('Content-Type')).toBe('application/pdf');expect(await pdf.text()).toBe('%PDF-test');
  expect((await maakConnectStagingRouter({...config,enabled:false},handlers)(req(crm,'/api/internal/connect/accounts'))).status).toBe(503);
 });
 it('rejects shared CRM origin, known production origins or non-https configuration',()=>{
  expect(()=>maakConnectStagingRouter({...config,origins:{crm,portal:crm,seller}},{})).toThrow();
  expect(()=>maakConnectStagingRouter({...config,origins:{crm:config.productionOrigins[0],portal,seller}},{})).toThrow();
  expect(()=>maakConnectStagingRouter({...config,productionOrigins:[]},{})).toThrow();
  expect(()=>maakConnectStagingRouter({...config,origins:{crm:'http://localhost',portal,seller}},{})).toThrow();
 });
 it('isolates contact management on the CRM surface without fallback to other handlers',async()=>{
  const contactControl=vi.fn(async()=>ok()),internal=vi.fn(async()=>ok());
  const route=maakConnectStagingRouter(config,{contactControl,internal});
  expect((await route(req(crm,'/api/internal/connect/contacttoegang'))).status).toBe(200);
  expect((await route(req(portal,'/api/internal/connect/contacttoegang'))).status).toBe(404);
  expect((await route(req(crm,'/api/internal/connect/contacttoegang',portal))).status).toBe(403);
  expect((await maakConnectStagingRouter(config,{internal})(req(crm,'/api/internal/connect/contacttoegang'))).status).toBe(503);
  expect(contactControl).toHaveBeenCalledTimes(1);expect(internal).not.toHaveBeenCalled();
 });
 it('isolates preferences on the external portal and fails closed without the dedicated handler',async()=>{
  const preferences=vi.fn(async()=>ok()),internal=vi.fn(async()=>ok());
  const route=maakConnectStagingRouter(config,{preferences,internal});
  expect((await route(req(portal,'/api/portal/voorkeuren'))).status).toBe(200);
  expect((await route(req(crm,'/api/portal/voorkeuren'))).status).toBe(404);
  expect((await route(req(seller,'/api/portal/voorkeuren'))).status).toBe(404);
  expect((await route(req(portal,'/api/portal/voorkeuren?account=other'))).status).toBe(404);
  expect((await maakConnectStagingRouter(config,{internal})(req(portal,'/api/portal/voorkeuren'))).status).toBe(503);
  expect(preferences).toHaveBeenCalledTimes(1);expect(internal).not.toHaveBeenCalled();
 });

});
