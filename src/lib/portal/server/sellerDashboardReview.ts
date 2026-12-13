import {sellerDashboard} from '../../../../portal/sellerDashboardContract';
// Review-only authorization boundary. Intentionally NOT composed into any runtime route.
// Production implementation must use verified seller identities and an independently
// scoped DB port, revalidating ownership and release on each read.
type Identity={issuer:string;subject:string;emailVerified:boolean};
type RecordRow={ownerSubject:string;released:boolean;dossier:unknown};
export function maakSellerDashboardReview(deps:{enabled:boolean;origin:string;issuer:string;verify:(token:string)=>Promise<Identity|null>;isAuthorizedSeller:(identity:Identity)=>Promise<boolean>;loadReleased:(identity:Identity)=>Promise<readonly RecordRow[]>}){
 if(new URL(deps.origin).origin!==deps.origin||!deps.origin.startsWith('https://'))throw Error('Invalid origin');
 const response=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'}});
 return async(req:Request)=>{
  if(!deps.enabled)return response(503,{ok:false});
  try{const u=new URL(req.url);if(u.origin!==deps.origin||u.pathname!=='/api/verkoper/dashboard'||u.search)return response(404,{ok:false});
   if(req.method!=='POST')return response(405,{ok:false});
   if(req.headers.get('Origin')!==deps.origin)return response(403,{ok:false});
   if(req.body!==null)return response(400,{ok:false});
   const token=req.headers.get('Authorization')?.match(/^Bearer ([^\s]{1,4096})$/)?.[1];if(!token)return response(401,{ok:false});
   const identity=await deps.verify(token);if(!identity||identity.issuer!==deps.issuer||!identity.subject||!identity.emailVerified)return response(401,{ok:false});
   if(!await deps.isAuthorizedSeller(identity))return response(403,{ok:false});
   const rows=await deps.loadReleased(identity);
   // Defense in depth: no partial result on cross-account data or unreleased row.
   if(rows.some(r=>r.ownerSubject!==identity.subject||r.released!==true))return response(503,{ok:false});
   if(!await deps.isAuthorizedSeller(identity))return response(403,{ok:false});
   return response(200,sellerDashboard.parse({items:rows.map(r=>r.dossier)}));
  }catch{return response(503,{ok:false})}
 };
}
