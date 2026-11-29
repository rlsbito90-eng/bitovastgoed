import {describe,it,expect,vi} from 'vitest';
import {maakStatusService} from './statusService';
vi.mock('./identityVerifier',()=>({maakSupabaseIdentityVerifier:()=>async()=>({issuer:'https://abcdefghijklmnopqrst.supabase.co/auth/v1',subject:'external-test',emailVerified:true})}));
const config={enabled:true,portalIssuer:'https://abcdefghijklmnopqrst.supabase.co/auth/v1',crmIssuer:'https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1'};
const portalOrigin='https://invest.example.invalid';
function setup(enabled=true){
 const db={query:vi.fn(async()=>({rows:[{status:'goedgekeurd',toegang:true,internal:'private'}]}))};
 const allowRequest=vi.fn(async()=>true);
 const handler=maakStatusService({config:{...config,enabled},portalOrigin,publishableKey:'sb_publishable_test',db,allowRequest});
 return {db,allowRequest,handler};
}
function request(origin=portalOrigin,token='Bearer test.token.signature'){
 return new Request(portalOrigin+'/api/portal/account/status',{method:'POST',headers:{Origin:origin,Authorization:token}});
}
describe('database-backed status handler composition',()=>{
 it('connects verified identity to narrow DB call and only returns status',async()=>{
  const {handler,db}=setup();const r=await handler(request());
  expect(r.status).toBe(200);expect(await r.json()).toEqual({ok:true,status:'goedgekeurd',toegang:true});
  expect(db.query).toHaveBeenCalledTimes(1);expect(r.headers.get('Cache-Control')).toContain('no-store');
 });
 it('blocks disabled service, bad origin and missing token before DB',async()=>{
  const disabled=setup(false);expect((await disabled.handler(request())).status).toBe(503);expect(disabled.db.query).not.toHaveBeenCalled();
  const {handler,db}=setup();expect((await handler(request('https://other.example.invalid'))).status).toBe(403);
  expect((await handler(request(portalOrigin,''))).status).toBe(401);expect(db.query).not.toHaveBeenCalled();
 });
 it('fails closed on limiter failure or database outage',async()=>{
  const {handler,allowRequest,db}=setup();allowRequest.mockResolvedValue(false);
  expect((await handler(request())).status).toBe(429);expect(db.query).not.toHaveBeenCalled();
  allowRequest.mockResolvedValue(true);db.query.mockRejectedValue(new Error('private connection'));
  expect((await handler(request())).status).toBe(503);
 });
});
