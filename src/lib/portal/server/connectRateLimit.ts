/** Server-only rate boundary. The hosting adapter must supply a trusted,
 * pseudonymous client key from its own verified ingress context. Never derive
 * it here from browser-provided forwarded headers, tokens or email addresses.
 * A shared atomic store is required; no per-instance in-memory fallback. */
export type RateSurface='crm'|'portal'|'seller';
export type RateBudgetDb={query:(sql:string,values:readonly string[])=>Promise<{rows:unknown[]}>};
export const RATE_BUDGET_SQL='select bito_portal_private.consume_request_budget($1::text,$2::text) as allowed';
export function maakConnectRateLimit(config:{origins:Record<RateSurface,string>;db:RateBudgetDb;trustedClientKey:(request:Request)=>Promise<string|null>;sellerWorkspace?:boolean}){
 if(typeof window!=='undefined'||typeof config.db?.query!=='function'||typeof config.trustedClientKey!=='function')throw Error('Missing server rate boundary');
 const origins={...config.origins};
 const sellerWorkspacePaths=new Set(['/api/verkoper/dashboard','/api/verkoper/toegang-aanvragen','/api/verkoper/foto','/api/verkoper/berichten','/api/verkoper/objectaanmelding','/api/verkoper/objectaanmelding/bestanden']);
 return async(request:Request):Promise<boolean>=>{
  try{
   if(request.method!=='POST')return false;
   const url=new URL(request.url);
   const surface:RateSurface|null=url.pathname.startsWith('/api/internal/connect/')?'crm':url.pathname.startsWith('/api/portal/')?'portal':(url.pathname==='/api/verkoper/mandaat'||config.sellerWorkspace===true&&sellerWorkspacePaths.has(url.pathname))?'seller':null;
   if(!surface||url.origin!==origins[surface]||request.headers.get('Origin')!==origins[surface])return false;
   const key=await config.trustedClientKey(request);
   // Opaque 256-bit ingress pseudonym, not a raw IP, token or account ID.
   if(typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key))return false;
   const {rows}=await config.db.query(RATE_BUDGET_SQL,[surface,key]);
   if(rows.length!==1||!rows[0]||typeof rows[0]!=='object'||!('allowed' in rows[0])||rows[0].allowed!==true)return false;
   return true;
  }catch{return false;}
 };
}
