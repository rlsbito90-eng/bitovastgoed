import type {VerifiedPortalIdentity} from '../accountToegang';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const max=20*1024*1024;
type Deps={origin:string;externalIssuer:string;internalIssuer:string;allowRequest:(r:Request)=>Promise<boolean>;verify:(token:string)=>Promise<VerifiedPortalIdentity|null>;
 /** One current authorization query, exact publication revision and reviewed
  * BROCHURE artifact only. No arbitrary file ID, storage path or variant. */
 readBrochure:(identity:VerifiedPortalIdentity,id:string,revision:number)=>Promise<Uint8Array|null>};
const headers={'Cache-Control':'private, no-store','Pragma':'no-cache','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
const fail=(status:number)=>new Response(null,{status,headers});
export function maakBrochureHttp(deps:Deps){
 return async(request:Request)=>{
  try{
   const url=new URL(request.url);
   if(url.pathname!=='/api/portal/aanbod/brochure')return fail(404);
   if(request.method!=='POST')return fail(405);
   if(new URL(deps.origin).origin!==deps.origin||!deps.origin.startsWith('https://')||deps.externalIssuer===deps.internalIssuer)return fail(503);
   if(request.headers.get('Origin')!==deps.origin)return fail(403);
   if(request.body!==null)return fail(400);
   const token=(request.headers.get('Authorization')??'').match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/i)?.[1];
   if(!token)return fail(401);
   if(!await deps.allowRequest(request))return fail(429);
   const params=url.searchParams,id=params.get('id'),rev=params.get('revision');
   if(!id||!uuid.test(id)||!rev||!/^\d{1,10}$/.test(rev)||Number(rev)>2147483647||params.getAll('id').length!==1||params.getAll('revision').length!==1||[...params.keys()].some(k=>k!=='id'&&k!=='revision'))return fail(404);
   const identity=await deps.verify(token);
   if(!identity||identity.issuer!==deps.externalIssuer||identity.emailVerified!==true||!identity.subject)return fail(401);
   const data=await deps.readBrochure(identity,id,Number(rev));
   if(!data)return fail(404);
   if(data.byteLength>max||new TextDecoder().decode(data.subarray(0,5))!=='%PDF-')return fail(503);
   return new Response(Uint8Array.from(data),{status:200,headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="Bito-Connect-Brochure.pdf"','Content-Length':String(data.byteLength)}});
  }catch{return fail(503);}
 };
}
