// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakVersionedOfferHttp,V1_PAGE_SQL,V1_DETAIL_SQL,V1_MEDIA_SQL,V1_BROCHURE_SQL} from './versionedOfferHttp';
const origin='https://connect.example.invalid',issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',subject='synthetic';
const id='20000000-0000-4000-8000-000000000001',photo='30000000-0000-4000-8000-000000000001',doc='30000000-0000-4000-8000-000000000002';
const identity={issuer,subject,emailVerified:true};
const item={id,revision:1,titel:'Testobject',regio:'Brabant',vastgoedtype:'Bedrijfspand',samenvatting:'Test',vraagprijs:100000,jaarhuur:10000,oppervlakte:100,verhuursituatie:null,strategie:null,objectId:'private',presentatie:{adres:'Detail only',prijsconditie:'k.k.',huurgrondslag:'contractueel',peildatum:'2026-11-30',rendementsbasisBevestigd:true,media:[{id:photo,type:'foto',mime:'image/jpeg',titel:'Gevel',bytes:3,hoofdfoto:true,storagePath:'private'},{id:doc,type:'document',mime:'application/pdf',titel:'Document',bytes:8}]},brochureBeschikbaar:true};
const req=(path:string,token='synthetic')=>new Request(origin+path,{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token}});
function setup(rows:readonly unknown[]){
 const query=vi.fn(async(_sql:string,_values:readonly (string|number|null)[])=>({rows}));
 const verify=vi.fn(async():Promise<typeof identity|null>=>identity);
 const lookup=vi.fn(async()=>({...identity,email:'person@example.invalid'}));
 const allowRequest=vi.fn(async()=>true);
 return {query,verify,lookup,allowRequest,...maakVersionedOfferHttp({origin,externalIssuer:issuer,verify,lookup,allowRequest,db:{query}})};
}
describe('strict V1 offers HTTP',()=>{
 it('queries the current identity with bound parameters and exposes only released card metadata',async()=>{
  const s=setup([{item}]);
  const res=await s.offerList(req('/api/portal/aanbod'));
  expect(res.status).toBe(200);
  expect(res.headers.get('Cache-Control')).toBe('private, no-store');
  expect(s.query).toHaveBeenCalledWith(V1_PAGE_SQL,[issuer,subject,'person@example.invalid',null,25]);
  const body=await res.json();
  expect(body.items[0].objectId).toBeUndefined();
  expect(body.items[0].presentatie.adres).toBeNull();
  expect(body.items[0].presentatie.media).toEqual([{id:photo,type:'foto',mime:'image/jpeg',titel:'Gevel',bytes:3,hoofdfoto:true}]);
 });
 it('returns only the requested detail and rejects mismatched IDs',async()=>{
  const s=setup([{item}]);
  expect((await s.offerDetail(req('/api/portal/aanbod/detail?id='+id))).status).toBe(200);
  expect(s.query).toHaveBeenCalledWith(V1_DETAIL_SQL,[issuer,subject,'person@example.invalid',id]);
  expect((await s.offerDetail(req('/api/portal/aanbod/detail?id='+photo))).status).toBe(503);
  s.query.mockResolvedValue({rows:[{item:null}]});
  expect((await s.offerDetail(req('/api/portal/aanbod/detail?id='+id))).status).toBe(404);
 });
 it('binds media to exact object revision and denies missing or unsupported results',async()=>{
  const s=setup([{mime:'image/jpeg',data:new Uint8Array([255,216,255])}]);
  const path='/api/portal/aanbod/media?id='+id+'&revision=1&mediaId='+photo;
  const res=await s.media(req(path));expect(res.status).toBe(200);
  expect(s.query).toHaveBeenCalledWith(V1_MEDIA_SQL,[issuer,subject,'person@example.invalid',id,1,photo]);
  s.query.mockResolvedValue({rows:[]});
  expect((await s.media(req(path))).status).toBe(404);
  s.query.mockResolvedValue({rows:[{mime:'text/html',data:new Uint8Array([1])}]});
  expect((await s.media(req(path))).status).toBe(503);
  expect((await s.media(req(path+'&revision=2'))).status).toBe(400);
 });
 it('denies unverified identities, excessive requests and invalid cursors without data access',async()=>{
  const s=setup([]);
  expect((await s.offerList(req('/api/portal/aanbod?cursor=invalid'))).status).toBe(400);
  s.allowRequest.mockResolvedValue(false);
  expect((await s.offerList(req('/api/portal/aanbod'))).status).toBe(429);
  s.allowRequest.mockResolvedValue(true);s.verify.mockResolvedValue(null);
  expect((await s.offerList(req('/api/portal/aanbod'))).status).toBe(401);
  expect(s.query).not.toHaveBeenCalled();
 });
 it('downloads only the authorized brochure for the exact revision and rejects non-PDF bytes',async()=>{
  const data=new TextEncoder().encode('%PDF-fixture');
  const s=setup([{data}]);
  const path='/api/portal/aanbod/brochure?id='+id+'&revision=1';
  const res=await s.brochure(req(path));
  expect(res.status).toBe(200);
  expect(res.headers.get('Content-Type')).toBe('application/pdf');
  expect(res.headers.get('Cache-Control')).toBe('private, no-store');
  expect(s.query).toHaveBeenCalledWith(V1_BROCHURE_SQL,[issuer,subject,'person@example.invalid',id,1]);
  s.query.mockResolvedValue({rows:[]});
  expect((await s.brochure(req(path))).status).toBe(404);
  s.query.mockResolvedValue({rows:[{data:new TextEncoder().encode('<html>invalid</html>')}]});
  expect((await s.brochure(req(path))).status).toBe(503);
  expect((await s.brochure(req(path+'&mediaId='+photo))).status).toBe(400);
  expect((await s.brochure(req('/api/portal/aanbod/brochure?id='+id+'&revision=0'))).status).toBe(404);
 });
});
