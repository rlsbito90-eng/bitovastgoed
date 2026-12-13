// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakSellerDashboardTransportReview,SELLER_REVIEW_READ_SQL,SELLER_REVIEW_REQUEST_SQL} from './sellerDashboardTransportReview';
import {maakSellerDashboardClient,maakSellerAccessRequestClient} from '../../../../portal/sellerDashboardClient';
const origin='https://seller.example.invalid',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1',subject='50000000-0000-4000-8000-000000000001',sessionId='60000000-0000-4000-8000-000000000001',email='a@example.invalid';
const empty={items:[]};
function fixture(enabled=true){
 const verify=vi.fn(async(_t:string)=>({issuer:externalIssuer,subject,emailVerified:true,sessionId}));
 const lookup=vi.fn(async(_i:string,_s:string)=>({issuer:externalIssuer,subject,emailVerified:true,email}));
 const query=vi.fn(async(_sql:string,_v:readonly unknown[])=>({rows:[{result:empty as unknown}]}));
 const allowRequest=vi.fn(async(_req:Request)=>true);
 const handler=maakSellerDashboardTransportReview({enabled,origin,externalIssuer,internalIssuer,verify,lookup,allowRequest,db:{query}});
 const send=(path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));};
 const client=maakSellerDashboardClient(async()=> 'a.b.c',send as typeof fetch);
 return {verify,lookup,query,allowRequest,handler,send,client};
}
describe('V3 disconnected seller transport',()=>{
 it('passes only verified provider identity to the exact read facade',async()=>{const f=fixture();expect(await f.client()).toEqual(empty);expect(f.query).toHaveBeenCalledExactlyOnceWith(SELLER_REVIEW_READ_SQL,[externalIssuer,subject,email]);expect(f.verify).toHaveBeenCalledTimes(2)});
 it('registers only the authenticated seller identity, without browser subject or email',async()=>{const f=fixture();f.query.mockResolvedValueOnce({rows:[{result:true}]});const request=maakSellerAccessRequestClient(async()=> 'a.b.c',f.send as typeof fetch);expect(await request()).toBe(true);expect(f.query).toHaveBeenCalledExactlyOnceWith(SELLER_REVIEW_REQUEST_SQL,[externalIssuer,subject,email]);expect((await f.send('/api/verkoper/toegang-aanvragen',{method:'POST',headers:{Authorization:'Bearer a.b.c'},body:'{}'})).status).toBe(400)});
 it('closed, rate-limited, internal, missing session or changed email responses fail closed',async()=>{const closed=fixture(false);await expect(closed.client()).rejects.toThrow();expect(closed.query).not.toHaveBeenCalled();const f=fixture();f.allowRequest.mockResolvedValueOnce(false);await expect(f.client()).rejects.toThrow();f.verify.mockResolvedValueOnce({issuer:internalIssuer,subject,emailVerified:true,sessionId});await expect(f.client()).rejects.toThrow();f.verify.mockResolvedValueOnce({issuer:externalIssuer,subject,emailVerified:true,sessionId:''});await expect(f.client()).rejects.toThrow();expect(f.query).not.toHaveBeenCalled();f.lookup.mockResolvedValueOnce({issuer:externalIssuer,subject,emailVerified:true,email}).mockResolvedValueOnce({issuer:externalIssuer,subject,emailVerified:true,email:'new@example.invalid'});await expect(f.client()).rejects.toThrow()});
 it('rejects browser-supplied identity and denies SQL null or unexpected fields',async()=>{const f=fixture();const init={method:'POST',headers:{Authorization:'Bearer a.b.c'}};expect((await f.send('/api/verkoper/dashboard?subject=other',init)).status).toBe(404);expect((await f.send('/api/verkoper/dashboard',{...init,body:'{}'})).status).toBe(400);expect(f.query).not.toHaveBeenCalled();f.query.mockResolvedValueOnce({rows:[{result:null}]});await expect(f.client()).rejects.toThrow();f.query.mockResolvedValueOnce({rows:[{result:{items:[],private:'secret'}}]});await expect(f.client()).rejects.toThrow()});
});
