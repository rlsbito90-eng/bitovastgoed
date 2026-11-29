// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakVersionedTermsHttp} from './versionedTermsHttp';
import {maakVersionedTermsClient} from '../../../../portal/versionedTermsContract';
const origin='https://connect.example.invalid',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
const versie='20000000-0000-4000-8000-000000000001',id='20000000-0000-4000-8000-000000000002',bewijs='20000000-0000-4000-8000-000000000003',hash='a'.repeat(64);
const pending={status:'akkoord_verplicht',versie,hash,tekst:'Synthetic terms',bewijs:null,datum:null};
const accepted={...pending,status:'geaccepteerd',bewijs,datum:'2026-11-29T12:00:00+00:00'};
const confirm={actie:'bevestigen' as const,versie,hash,bevoegd:true as const,akkoord:true as const};
function setup(){
 const platform=vi.fn(async(_identity:unknown,c:{actie:string})=>({...c.actie==='lezen'?pending:accepted,geldigTot:null}));
 const object=vi.fn(async(_identity:unknown,c:{actie:string;id:string;revision:number;soort:string})=>({...c.actie==='lezen'?pending:accepted,id:c.id,revision:c.revision,soort:c.soort}));
 const allowRequest=vi.fn(async()=>true);
 const handler=maakVersionedTermsHttp({origin,externalIssuer,internalIssuer,allowRequest,verify:async token=>({issuer:token==='internal'?internalIssuer:externalIssuer,subject:'synthetic',emailVerified:token!=='unverified'}),platform,object});
 const raw=(scope:string,body:unknown,token='external',source=origin)=>handler(new Request(origin+'/api/portal/akkoorden/'+scope,{method:'POST',headers:{Origin:source,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)}));
 const send=((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));}) as typeof fetch;
 return {platform,object,allowRequest,raw,client:maakVersionedTermsClient(async()=>'external',send)};
}
describe('independent agreement HTTP boundary',()=>{
 it('reads and confirms exact independent versions with private response headers',async()=>{
  const {client,raw}=setup();
  expect((await client.platform({actie:'lezen'})).status).toBe('akkoord_verplicht');
  expect((await client.platform(confirm)).bewijs).toBe(bewijs);
  expect((await client.object({actie:'lezen',id,revision:7,soort:'object_nda'})).status).toBe('akkoord_verplicht');
  expect((await client.object({...confirm,id,revision:7,soort:'buyer_fee'})).bewijs).toBe(bewijs);
  expect((await raw('platform',{actie:'lezen'})).headers.get('Cache-Control')).toBe('private, no-store');
 });
 it('rejects wrong issuer, origin, unverified identity, extra identity fields and missing consent',async()=>{
  const {raw,platform}=setup();
  expect((await raw('platform',{actie:'lezen'},'internal')).status).toBe(401);
  expect((await raw('platform',{actie:'lezen'},'unverified')).status).toBe(401);
  expect((await raw('platform',{actie:'lezen'},'external','https://other.invalid')).status).toBe(403);
  expect((await raw('platform',{actie:'lezen',subject:'other'})).status).toBe(400);
  expect((await raw('platform',{...confirm,bevoegd:false})).status).toBe(400);
  expect((await raw('platform',{actie:'lezen',extra:'a'.repeat(3000)})).status).toBe(400);
  expect(platform).not.toHaveBeenCalled();
 });
 it('rejects mismatching receipts, extra response fields and unavailable agreements',async()=>{
  const {raw,platform,object,allowRequest}=setup();
  platform.mockResolvedValueOnce({...accepted,hash:'b'.repeat(64),geldigTot:null});
  expect((await raw('platform',confirm)).status).toBe(503);
  object.mockResolvedValueOnce({...accepted,id,revision:8,soort:'buyer_fee'});
  expect((await raw('object',{...confirm,id,revision:7,soort:'buyer_fee'})).status).toBe(503);
  object.mockRejectedValueOnce(Object.assign(Error('terms_not_available'),{code:'42501'}));
  expect((await raw('object',{actie:'lezen',id,revision:7,soort:'buyer_fee'})).status).toBe(404);
  platform.mockRejectedValueOnce(Error('terms_revision_conflict'));
  expect((await raw('platform',confirm)).status).toBe(409);
  allowRequest.mockResolvedValueOnce(false);
  expect((await raw('platform',{actie:'lezen'})).status).toBe(429);
 });
});
