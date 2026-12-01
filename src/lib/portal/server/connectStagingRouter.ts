type Handler=(request:Request)=>Promise<Response>;
type Surface='crm'|'portal'|'seller';
const internalPaths=['/api/internal/connect/accounts','/api/internal/connect/onboarding-review','/api/internal/connect/publicatie','/api/internal/connect/voorwaardenhistorie','/api/internal/connect/interesse','/api/internal/connect/mandaatlink','/api/internal/connect/templates','/api/internal/connect/documenten','/api/internal/connect/relatieakkoorden','/api/internal/connect/relatieakkoord-pdf','/api/internal/connect/document-pdf','/api/internal/connect/objectvoorwaarden','/api/internal/connect/platform-activering'] as const;
const termsPaths=['/api/portal/akkoorden/registratie','/api/portal/akkoorden/registratie-pdf','/api/portal/akkoorden/platform','/api/portal/akkoorden/platform-pdf','/api/portal/akkoorden/object','/api/portal/akkoorden/historie','/api/portal/akkoorden/bewijs-pdf'] as const;
const routes=[
 ...internalPaths.map(path=>({path,surface:'crm' as const,handler:'internal' as const,query:false})),
 {path:'/api/internal/connect/contacttoegang',surface:'crm',handler:'contactControl',query:false},
 ...termsPaths.map(path=>({path,surface:'portal' as const,handler:'terms' as const,query:false})),
 {path:'/api/portal/voorkeuren',surface:'portal',handler:'preferences',query:false},
 {path:'/api/portal/account/status',surface:'portal',handler:'status',query:false},
 {path:'/api/portal/aanbod',surface:'portal',handler:'offerList',query:true},
 {path:'/api/portal/aanbod/detail',surface:'portal',handler:'offerDetail',query:true},
 {path:'/api/portal/aanbod/brochure',surface:'portal',handler:'brochure',query:true},
 {path:'/api/portal/aanbod/media',surface:'portal',handler:'media',query:true},
 {path:'/api/portal/voorwaarden',surface:'portal',handler:'objectActions',query:false},
 {path:'/api/verkoper/mandaat',surface:'seller',handler:'sellerMandate',query:false},
] as const;
type HandlerKey=typeof routes[number]['handler'];
export type StagingHandlers=Partial<Record<HandlerKey,Handler>>;
const validOrigin=(s:string)=>{try{return new URL(s).origin===s&&new URL(s).protocol==='https:';}catch{return false;}};
const common={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const reject=(status:number)=>new Response(JSON.stringify({ok:false}),{status,headers:{...common,'Content-Type':'application/json; charset=utf-8'}});
/** Fetch-compatible routing boundary for staging only. Adapters still
 * independently verify tokens, live roles, revision, rate limits and data
 * authorization. No automatic registration of legacy routes, no deployment.
 * Missing handlers remain unavailable, never fall back to another adapter. */
export function maakConnectStagingRouter(config:{environment:'staging';enabled:boolean;origins:Record<Surface,string>;productionOrigins:readonly string[]},handlers:StagingHandlers):Handler{
 const origins={...config.origins},registered={...handlers};
 if(config.environment!=='staging'||!Object.values(origins).every(validOrigin)||origins.crm===origins.portal||origins.crm===origins.seller||!config.productionOrigins.length||!config.productionOrigins.every(validOrigin)||Object.values(origins).some(o=>config.productionOrigins.includes(o)))throw Error('Invalid staging routing configuration');
 const enabled=config.enabled===true;
 return async request=>{
  try{
   if(!enabled)return reject(503);
   const url=new URL(request.url);
   const route=routes.find(r=>r.path===url.pathname);
   if(!route||url.origin!==origins[route.surface]||(!route.query&&url.search))return reject(404);
   if(request.method!=='POST')return reject(405);
   if(request.headers.get('Origin')!==origins[route.surface])return reject(403);
   // No internal generic /account/review endpoint and no wildcard dispatch.
   const handler=registered[route.handler];
   if(!handler)return reject(503);
   const result=await handler(request);
   if(result.status<200||(result.status>=300&&result.status<400)||result.headers.has('Location'))return reject(503);
   const headers=new Headers(common);
   for(const name of ['Content-Type','Content-Disposition','Content-Length']){const value=result.headers.get(name);if(value!==null)headers.set(name,value);}
   return new Response(result.body,{status:result.status,headers});
  }catch{return reject(503);}
 };
}
