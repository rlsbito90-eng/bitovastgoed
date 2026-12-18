import { maakDatabaseAccountStatus, type RegistrationQuery, type AccountStatusUnavailableCategory } from './accountStatusDb.ts';
import type { PortalIdentityConfig, VerifiedPortalIdentity } from '../accountToegang';

const issuerPattern=/^https:\/\/[a-z0-9]{20}\.supabase\.co\/auth\/v1$/;
function response(status:number,body:object){
 return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
}
/** Trusted server composition. The injected verifier must be a real provider
 * verifier in production; synthetic verification is confined to the CI test. */
export function maakStatusHttpCore(deps:{
 config:PortalIdentityConfig;
 portalOrigin:string;
 db:RegistrationQuery;
 allowRequest:(request:Request)=>Promise<boolean>;
 verifieerPortalToken:(token:string)=>Promise<VerifiedPortalIdentity|null>;
 controleerActueleToegang?:(identity:VerifiedPortalIdentity)=>Promise<boolean>;
 reportUnavailable?:(category:AccountStatusUnavailableCategory)=>void;
}){
 const config={...deps.config},portalOrigin=deps.portalOrigin;
 let enabled=false;
 try{const u=new URL(portalOrigin);enabled=config.enabled===true&&u.protocol==='https:'&&u.origin===portalOrigin&&issuerPattern.test(config.portalIssuer)&&issuerPattern.test(config.crmIssuer)&&config.portalIssuer!==config.crmIssuer;}catch{/* closed */}
 const report=(category:AccountStatusUnavailableCategory)=>{
  try{
   if(deps.reportUnavailable)deps.reportUnavailable(category);
   else console.warn('[bito-connect] account_status_unavailable',category);
  }catch{/* Diagnostics must never alter the HTTP response. */}
 };
 const status=maakDatabaseAccountStatus({db:deps.db,leesConfig:async()=>config,verifieerPortalToken:deps.verifieerPortalToken,controleerActueleToegang:deps.controleerActueleToegang,reportUnavailable:report});
 return async(request:Request):Promise<Response>=>{
  try{
   if(!enabled){report('configuration');return response(503,{ok:false,reden:'niet_beschikbaar'});}
   if(request.method!=='POST')return response(405,{ok:false,reden:'methode_niet_toegestaan'});
   if(request.headers.get('Origin')!==portalOrigin)return response(403,{ok:false,reden:'geen_toegang'});
   const token=(request.headers.get('Authorization')??'').match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/i)?.[1];
   if(!token)return response(401,{ok:false,reden:'geen_toegang'});
   if(!await deps.allowRequest(request))return response(429,{ok:false,reden:'te_veel_verzoeken'});
   const result=await status(token);
   return response(result.ok===true?200:result.reden==='geen_toegang'?401:503,result);
  }catch{report('request_processing');return response(503,{ok:false,reden:'niet_beschikbaar'});}
 };
}
