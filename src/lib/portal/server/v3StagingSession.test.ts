// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakV3StagingSessionCheck,maakV3StagingIdentityVerifiers,V3_STAGING_ISSUER,V3_STAGING_SESSION_SQL} from './v3StagingSession';
const user='de000000-0000-4000-8000-000000009951',session='de000000-0000-4000-8000-000000009953';
describe('V3 staging session port',()=>{
 it('passes immutable seller kind and exact staging identity',async()=>{
  const query=vi.fn(async()=>({rows:[{allowed:true}]}));
  expect(await maakV3StagingSessionCheck('seller',{query})(V3_STAGING_ISSUER,user,session)).toBe(true);
  expect(query).toHaveBeenCalledWith(V3_STAGING_SESSION_SQL.seller,[user,session]);
 });
 it('binds admin independently of caller identity',async()=>{
  const query=vi.fn(async()=>({rows:[{allowed:true}]}));
  expect(await maakV3StagingSessionCheck('admin',{query})(V3_STAGING_ISSUER,user,session)).toBe(true);
  expect(query).toHaveBeenCalledWith(V3_STAGING_SESSION_SQL.admin,[user,session]);
 });
 it('rejects other issuer and malformed identifiers before SQL',async()=>{
  const query=vi.fn(async()=>({rows:[{allowed:true}]})),check=maakV3StagingSessionCheck('seller',{query});
  expect(await check('https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1',user,session)).toBe(false);
  expect(await check(V3_STAGING_ISSUER,'invalid',session)).toBe(false);
  expect(await check(V3_STAGING_ISSUER,user,'invalid')).toBe(false);
  expect(query).not.toHaveBeenCalled();
 });
 for(const rows of [[],[{allowed:false}],[{allowed:'true'}],[{allowed:true,extra:true}],[{allowed:true},{allowed:true}],[null]]){
  it('fails closed for '+JSON.stringify(rows),async()=>expect(await maakV3StagingSessionCheck('seller',{query:async()=>({rows})})(V3_STAGING_ISSUER,user,session)).toBe(false));
 }
 it('fails closed on database error',async()=>expect(await maakV3StagingSessionCheck('seller',{query:async()=>{throw Error('offline')}})(V3_STAGING_ISSUER,user,session)).toBe(false));
 it('rejects shared ports or non-staging target before provider construction',()=>{
  const db={query:async()=>({rows:[]})};
  expect(()=>maakV3StagingIdentityVerifiers({projectRef:'omdxaxicsolspjzbsjfb',publishableKey:'',sessionDbs:{seller:db,admin:db}})).toThrow();
  expect(()=>maakV3StagingIdentityVerifiers({projectRef:'qjidjzhqftohhfuqlsbj',publishableKey:'',sessionDbs:{seller:db,admin:{...db}}})).toThrow();
 });
});

import {maakV3StagingSellerTransport,maakSellerDashboardTransportReview,SELLER_REVIEW_REQUEST_SQL} from './sellerDashboardTransportReview';
import {maakV3StagingAdminTransport,maakSellerAdminTransportReview,SELLER_ADMIN_REVIEW_SQL} from './sellerAdminTransportReview';
describe('V3 isolated HTTP composition',()=>{
 const sellerId=user, adminId='de000000-0000-4000-8000-000000009952',adminSession='de000000-0000-4000-8000-000000009954';
 const origin='https://seller.example.invalid',crmOrigin='https://crm.example.invalid',projectRef='omdxaxicsolspjzbsjfb';
 const verify=async(t:string)=>t==='s.b.c'?{issuer:V3_STAGING_ISSUER,subject:sellerId,emailVerified:true,sessionId:session}:t==='a.b.c'?{issuer:V3_STAGING_ISSUER,subject:adminId,emailVerified:true,sessionId:adminSession}:null;
 const lookup=async(i:string,s:string)=>i===V3_STAGING_ISSUER&&s===sellerId?{issuer:i,subject:s,emailVerified:true,email:'seller@example.invalid'}:null;
 const post=(host:string,path:string,token:string,body?:unknown)=>new Request(host+path,{method:'POST',headers:{Origin:host,Authorization:'Bearer '+token,...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 function fixture(enabled=true){
  const sellerQuery=vi.fn(async(sql:string,values:readonly unknown[])=>{
   if(sql===V3_STAGING_SESSION_SQL.seller)return {rows:[{allowed:values[0]===sellerId&&values[1]===session}]};
   if(sql===SELLER_REVIEW_REQUEST_SQL)return {rows:[{result:true}]};
   throw Error('unexpected seller SQL');
  });
  const adminQuery=vi.fn(async(sql:string,values:readonly unknown[])=>{
   if(sql===V3_STAGING_SESSION_SQL.admin)return {rows:[{allowed:values[0]===adminId&&values[1]===adminSession}]};
   if(sql===SELLER_ADMIN_REVIEW_SQL.intakeSummary)return {rows:[{result:{teBeoordelen:0}}]};
   throw Error('unexpected admin SQL');
  });
  const base={enabled,projectRef,verify,lookup,allowRequest:async()=>true};
  const sellerDeps={...base,origin,db:{query:sellerQuery}};
  const adminDeps={...base,origin:crmOrigin,db:{query:adminQuery},isAdmin:async(id:string)=>id===adminId};
  return {seller:maakV3StagingSellerTransport(sellerDeps),admin:maakV3StagingAdminTransport(adminDeps),sellerQuery,adminQuery,sellerDeps,adminDeps};
 }
 it('permits valid role-matched staging requests with session rechecks',async()=>{
  const f=fixture();
  expect((await f.seller(post(origin,'/api/verkoper/toegang-aanvragen','s.b.c'))).status).toBe(200);
  expect(f.sellerQuery).toHaveBeenCalledWith(SELLER_REVIEW_REQUEST_SQL,[V3_STAGING_ISSUER,sellerId,'seller@example.invalid']);
  expect((await f.admin(post(crmOrigin,'/api/internal/connect/verkopers-review','a.b.c',{actie:'aanmeldingen_telling'}))).status).toBe(200);
  expect(f.adminQuery).toHaveBeenCalledWith(SELLER_ADMIN_REVIEW_SQL.intakeSummary,[adminId]);
 });
 it('rejects same-issuer wrong-role tokens before business SQL',async()=>{
  const f=fixture();
  expect((await f.seller(post(origin,'/api/verkoper/toegang-aanvragen','a.b.c'))).status).toBe(401);
  expect((await f.admin(post(crmOrigin,'/api/internal/connect/verkopers-review','s.b.c',{actie:'aanmeldingen_telling'}))).status).toBe(403);
  expect(f.sellerQuery.mock.calls.every(([sql])=>sql===V3_STAGING_SESSION_SQL.seller)).toBe(true);
  expect(f.adminQuery.mock.calls.every(([sql])=>sql===V3_STAGING_SESSION_SQL.admin)).toBe(true);
 });
 it('does not relax existing separate-issuer contract or closed route',async()=>{
  const f=fixture(false),issuers={internalIssuer:V3_STAGING_ISSUER,externalIssuer:V3_STAGING_ISSUER};
  expect(()=>maakSellerDashboardTransportReview({...f.sellerDeps,...issuers})).toThrow();
  expect(()=>maakSellerAdminTransportReview({...f.adminDeps,...issuers})).toThrow();
  expect(()=>maakV3StagingSellerTransport({...f.sellerDeps,projectRef:'qjidjzhqftohhfuqlsbj'})).toThrow();
  expect(()=>maakV3StagingAdminTransport({...f.adminDeps,projectRef:'qjidjzhqftohhfuqlsbj'})).toThrow();
  expect((await f.seller(post(origin,'/api/verkoper/toegang-aanvragen','s.b.c'))).status).toBe(503);
  expect((await f.admin(post(crmOrigin,'/api/internal/connect/verkopers-review','a.b.c',{actie:'aanmeldingen_telling'}))).status).toBe(503);
  expect(f.sellerQuery).not.toHaveBeenCalled();expect(f.adminQuery).not.toHaveBeenCalled();
 });
});
