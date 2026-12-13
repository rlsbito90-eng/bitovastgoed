import {sellerDashboard} from '../../../../portal/sellerDashboardContract';
import type {VerifiedUser} from './identityVerifier';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const issuerPattern=/^https:\/\/[a-z0-9]{20}\.supabase\.co\/auth\/v1$/;
const emailPattern=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Exact disposable rehearsal facade. Not imported by the production or staging composition.
export const SELLER_REVIEW_REQUEST_SQL='select seller_v3_review.request_access($1::text,$2::uuid,$3::text) as result';
export const SELLER_REVIEW_PHOTO_SQL='select mime,data from seller_v3_review.read_photo($1::text,$2::uuid,$3::text,$4::uuid,$5::uuid)';
export const SELLER_REVIEW_READ_SQL='select seller_v3_review.read_dashboard($1::text,$2::uuid,$3::text) as result';
type Db={query:(sql:string,values:readonly unknown[])=>Promise<{rows:readonly unknown[]}>};
type Lookup=(issuer:string,subject:string)=>Promise<{issuer:string;subject:string;emailVerified:boolean;email:string|null}|null>;
type Verify=(token:string)=>Promise<VerifiedUser|null>;
const response=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'}});
export function maakSellerDashboardTransportReview(deps:{enabled:boolean;origin:string;externalIssuer:string;internalIssuer:string;verify:Verify;lookup:Lookup;allowRequest:(req:Request)=>Promise<boolean>;db:Db}){
 if(new URL(deps.origin).origin!==deps.origin||!deps.origin.startsWith('https://')||!issuerPattern.test(deps.externalIssuer)||!issuerPattern.test(deps.internalIssuer)||deps.externalIssuer===deps.internalIssuer)throw Error('Invalid review boundaries');
 const identity=async(token:string)=>{
  const v=await deps.verify(token);if(!v||v.issuer!==deps.externalIssuer||v.emailVerified!==true||!uuid.test(v.subject)||!v.sessionId||!uuid.test(v.sessionId))return null;
  const u=await deps.lookup(v.issuer,v.subject);if(!u||u.issuer!==v.issuer||u.subject!==v.subject||u.emailVerified!==true||!u.email||u.email!==u.email.trim().toLowerCase()||u.email.length>254||!emailPattern.test(u.email))return null;
  return {issuer:v.issuer,subject:v.subject,sessionId:v.sessionId,email:u.email};
 };
 return async(req:Request)=>{
  if(!deps.enabled)return response(503,{ok:false});
  try{
   const url=new URL(req.url),photo=url.pathname==='/api/verkoper/foto';if(url.origin!==deps.origin||!['/api/verkoper/dashboard','/api/verkoper/toegang-aanvragen','/api/verkoper/foto'].includes(url.pathname)||(!photo&&url.search))return response(404,{ok:false});
   const releaseId=url.searchParams.get('releaseId'),mediaId=url.searchParams.get('mediaId');
   if(photo&&(!releaseId||!mediaId||!uuid.test(releaseId)||!uuid.test(mediaId)||Array.from(url.searchParams.keys()).sort().join(',')!=='mediaId,releaseId'))return response(400,{ok:false});
   if(req.method!=='POST')return response(405,{ok:false});
   if(req.headers.get('Origin')!==deps.origin)return response(403,{ok:false});
   if(req.body!==null)return response(400,{ok:false});
   const token=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/)?.[1];
   if(!token||token.length>8192)return response(401,{ok:false});
   if(!await deps.allowRequest(req))return response(429,{ok:false});
   const before=await identity(token);if(!before)return response(401,{ok:false});
   if(photo){
    const {rows}=await deps.db.query(SELLER_REVIEW_PHOTO_SQL,[before.issuer,before.subject,before.email,releaseId,mediaId]);
    if(rows.length!==1)return response(404,{ok:false});
    const row=rows[0] as {mime?:unknown;data?:unknown},mime=row.mime,data=row.data;
    if(typeof mime!=='string'||!['image/jpeg','image/png','image/webp'].includes(mime)||!(data instanceof Uint8Array)||data.length<12||data.length>20*1024*1024)return response(404,{ok:false});
    const valid=mime==='image/png'?data[0]===137&&data[1]===80&&data[2]===78&&data[3]===71:mime==='image/jpeg'?data[0]===255&&data[1]===216&&data[2]===255:String.fromCharCode(...data.slice(0,4))==='RIFF'&&String.fromCharCode(...data.slice(8,12))==='WEBP';
    if(!valid)return response(404,{ok:false});
    const after=await identity(token);if(!after||after.issuer!==before.issuer||after.subject!==before.subject||after.sessionId!==before.sessionId||after.email!==before.email)return response(403,{ok:false});
    const copy=new Uint8Array(data.length);copy.set(data);
    return new Response(copy,{headers:{'Content-Type':mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'}});
   }
   const requesting=url.pathname==='/api/verkoper/toegang-aanvragen';
   if(requesting){const check=await identity(token);if(!check||check.subject!==before.subject||check.sessionId!==before.sessionId||check.email!==before.email)return response(403,{ok:false});}
   const {rows}=await deps.db.query(requesting?SELLER_REVIEW_REQUEST_SQL:SELLER_REVIEW_READ_SQL,[before.issuer,before.subject,before.email]);
   if(rows.length!==1||!rows[0]||typeof rows[0]!=='object'||!('result' in rows[0]))return response(503,{ok:false});
   if(requesting)return rows[0].result===true?response(200,{ok:true}):response(503,{ok:false});
   if(rows[0].result===null)return response(403,{ok:false});
   const result=sellerDashboard.parse(rows[0].result);
   const after=await identity(token);if(!after||after.issuer!==before.issuer||after.subject!==before.subject||after.sessionId!==before.sessionId||after.email!==before.email)return response(403,{ok:false});
   return response(200,result);
  }catch{return response(503,{ok:false})}
 };
}
