import {describe,it,expect,vi} from 'vitest';
import {maakBrochureHttp} from './brochureHttp';
const origin='https://connect.example.invalid',externalIssuer='external',internalIssuer='internal',id='00000000-0000-4000-8000-000000000001';
const bytes=new TextEncoder().encode('%PDF-test');
const verify=vi.fn(async(token:string)=>({issuer:token==='crm'?internalIssuer:externalIssuer,subject:'account',emailVerified:true}));
const readBrochure=vi.fn(async()=>bytes as Uint8Array|null);
const handler=maakBrochureHttp({origin,externalIssuer,internalIssuer,allowRequest:async()=>true,verify,readBrochure});
const request=(suffix='',token='portal')=>new Request(origin+'/api/portal/aanbod/brochure?id='+id+'&revision=3'+suffix,{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token}});
describe('brochure-only download',()=>{
 it('returns only an authorized PDF with private headers',async()=>{
  const r=await handler(request());expect(r.status).toBe(200);expect(r.headers.get('Cache-Control')).toContain('no-store');expect(r.headers.get('Content-Disposition')).toContain('Brochure');expect(Array.from(new Uint8Array(await r.arrayBuffer()))).toEqual(Array.from(bytes));
 });
 it('denies internal token and variant or file injection',async()=>{
  readBrochure.mockClear();expect((await handler(request('','crm'))).status).toBe(401);expect((await handler(request('&variant=im'))).status).toBe(404);expect((await handler(request('&file=private'))).status).toBe(404);expect(readBrochure).not.toHaveBeenCalled();
 });
 it('does not substitute a missing or withdrawn brochure',async()=>{
  readBrochure.mockResolvedValueOnce(null);expect((await handler(request())).status).toBe(404);
 });
});
