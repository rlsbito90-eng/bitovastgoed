// Production release boundary, independent of hosted-preview.mjs.
 // This is NOT a deployed composition and creates no connections or credentials.
 // Populate reviewed target identities only after explicit production approval.
 // The independently approved deployment SHA is pinned in protected configuration,
 // not inside its own Git commit (which would be self-referential).
// Owner approved the database/project identity on 7 December 2026 after the
// existing external auth project was retired from synthetic acceptance.
// CRM canonical origin corrected on 8 December after Vercel alias verification.
// Both Shared Transaction Pooler hosts confirmed in owner dashboard screenshots
// on 7 December 2026. Runtime approval remains null pending closed installation,
// credential validation, recovery and explicit activation approval.
export const APPROVED_PRODUCTION_IDENTITY=Object.freeze({
 crmOrigin:'https://bitovastgoed.vercel.app',
 crmProjectRef:'vyjocdlwfxrblusfngfq',
 crmPoolerHost:'aws-1-eu-north-1.pooler.supabase.com',
 externalProjectRef:'qjidjzhqftohhfuqlsbj',
 externalPoolerHost:'aws-1-eu-north-1.pooler.supabase.com',
 portalOrigin:'https://connect.bitovastgoed.nl',
 projectId:'prj_QMx7ArR38iYAz1WApdqKYqWBOzkn'
});
// Initial operational candidate: exact external project only. This record
// does not open either database gate or assign a public domain.
export const APPROVED_PRODUCTION_TARGETS=APPROVED_PRODUCTION_IDENTITY;
export const APPROVED_PRODUCTION_BRANCH='feat/connect-external-activation-20261217';
// Initial launch excludes seller document intake until worker safety is proven.
export const PRODUCTION_DOCUMENT_UPLOAD_APPROVED=false;
const CRM=APPROVED_PRODUCTION_IDENTITY.crmProjectRef;
const BLOCKED_REFS=new Set([CRM,'omdxaxicsolspjzbsjfb','xfygspvpeugxowxbcvnm','ljudxyrqoifhfikueric']);
const BLOCKED_PROJECTS=new Set(['prj_oU7EipRl3D0tgO8RN1Wowv2rHhbh','prj_c1Y9znOjf4LXIJlig25Kzpugs445','prj_yqF0AaRVQoEIFSI5ggpds58pEkyM']);
const REF=/^[a-z0-9]{20}$/;
const SHA=/^[a-f0-9]{40}$/;
const POOLER=/^aws-[0-9]+-[a-z]{2}-[a-z]+-[0-9]+\.pooler\.supabase\.com$/;
const PROJECT=/^prj_[A-Za-z0-9]{10,80}$/;
const validOrigin=s=>{try{const u=new URL(s);return u.protocol==='https:'&&u.origin===s&&!u.port&&!u.hostname.endsWith('.vercel.app')&&u.hostname!=='localhost'&&u.hostname.includes('.');}catch{return false;}};
export const SELLER_WORKSPACE_PATHS=Object.freeze(['/api/verkoper/dashboard','/api/verkoper/toegang-aanvragen','/api/verkoper/foto','/api/verkoper/berichten','/api/verkoper/objectaanmelding','/api/verkoper/objectaanmelding/bestanden']);
export const isSellerWorkspacePath=path=>SELLER_WORKSPACE_PATHS.includes(path);
export const isProductionSellerWorkspacePath=path=>isSellerWorkspacePath(path)&&(path!=='/api/verkoper/objectaanmelding/bestanden'||PRODUCTION_DOCUMENT_UPLOAD_APPROVED);
const paths=new Map([
 ['/api/portal/account/status',false],['/api/portal/aanbod',true],['/api/portal/aanbod/detail',true],
 ['/api/portal/aanbod/brochure',true],['/api/portal/aanbod/media',true],['/api/portal/voorwaarden',false],
 ['/api/portal/akkoorden/registratie',false],['/api/portal/akkoorden/registratie-pdf',false],
 ['/api/portal/akkoorden/platform',false],['/api/portal/akkoorden/platform-pdf',false],
 ['/api/portal/akkoorden/object',false],['/api/portal/akkoorden/historie',false],
 ['/api/portal/akkoorden/bewijs-pdf',false],['/api/portal/voorkeuren',false],['/api/verkoper/mandaat',false]
]);
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const deny=(status=503)=>new Response(JSON.stringify({ok:false}),{status,headers});
const fail=()=>{throw Error('Connect production release boundary rejected');};
// Explicit reviewed record is passed to the pure validator for testing only.
// The runtime factory below always uses the source-controlled approval record.
export function validateProductionRelease(env,record){
 if(!record||typeof record!=='object'||Object.keys(record).sort().join(',')!=='crmOrigin,crmPoolerHost,crmProjectRef,externalPoolerHost,externalProjectRef,portalOrigin,projectId')fail();
 const {crmOrigin,crmPoolerHost,crmProjectRef,externalPoolerHost,externalProjectRef,portalOrigin,projectId}=record;
 const commit=env.BITO_CONNECT_PRODUCTION_EXPECTED_COMMIT;
 if(Object.entries(APPROVED_PRODUCTION_IDENTITY).some(([k,v])=>record[k]!==v)||!POOLER.test(crmPoolerHost)||!POOLER.test(externalPoolerHost)||!SHA.test(commit)||crmProjectRef!==CRM||!REF.test(externalProjectRef)||BLOCKED_REFS.has(externalProjectRef)||
 !PROJECT.test(projectId)||BLOCKED_PROJECTS.has(projectId)||!validOrigin(portalOrigin)||
 crmOrigin!=='https://bitovastgoed.vercel.app'||
 portalOrigin===crmOrigin||['https://bitovastgoed.nl','https://www.bitovastgoed.nl'].includes(portalOrigin))fail();
 if(env.VERCEL!=='1'||env.VERCEL_ENV!=='production'||env.VERCEL_TARGET_ENV!=='production'||
 env.VERCEL_PROJECT_ID!==projectId||env.VERCEL_GIT_PROVIDER!=='github'||
 env.VERCEL_GIT_REPO_OWNER!=='rlsbito90-eng'||env.VERCEL_GIT_REPO_SLUG!=='bitovastgoed'||
 env.VERCEL_GIT_COMMIT_REF!==APPROVED_PRODUCTION_BRANCH||env.VERCEL_GIT_COMMIT_SHA!==commit||
 env.BITO_CONNECT_PRODUCTION_ENABLED!=='true'||env.BITO_CONNECT_PRODUCTION_CRM_REF!==crmProjectRef||
 env.BITO_CONNECT_PRODUCTION_EXTERNAL_REF!==externalProjectRef||env.BITO_CONNECT_PRODUCTION_ORIGIN!==portalOrigin||
 env.BITO_CONNECT_PRODUCTION_CRM_POOLER_HOST!==crmPoolerHost||env.BITO_CONNECT_PRODUCTION_EXTERNAL_POOLER_HOST!==externalPoolerHost||
 Object.keys(env).some(k=>k.startsWith('BITO_CONNECT_')&&(/ACCEPTANCE|PREVIEW|CONNECTION_PROBE|UX_REVIEW/.test(k))&&env[k]!==undefined))fail();
 return Object.freeze({...record,commit});
}
// Pure, fail-closed ingress contract. The gate must be authoritative and checked
// on every request. It cannot replace operation-level auth, session or RLS checks.
// No handler is constructed/called until the approval and gate checks pass.
export function makeProductionBoundary({env,readActivation,handle}){
 return async request=>{
  try{
   const release=validateProductionRelease(env,APPROVED_PRODUCTION_TARGETS);
   const url=new URL(request.url);
   const seller=isProductionSellerWorkspacePath(url.pathname);
   const sellerEnabled=seller&&env.BITO_CONNECT_PRODUCTION_SELLER_WORKSPACE_ENABLED==='true';
   const allowsQuery=sellerEnabled?['/api/verkoper/foto','/api/verkoper/objectaanmelding/bestanden'].includes(url.pathname):paths.get(url.pathname);
   if(url.origin!==release.portalOrigin||(!paths.has(url.pathname)&&!sellerEnabled)||(!allowsQuery&&url.search))return deny(404);
   if(request.method!=='POST')return deny(405);
   if(request.headers.get('Origin')!==release.portalOrigin)return deny(403);
   if(typeof readActivation!=='function'||typeof handle!=='function'||await readActivation(release,request)!==true)return deny();
   const result=await handle(request,release);
   if(!(result instanceof Response)||result.status<200||(result.status>=300&&result.status<400)||result.headers.has('Location'))return deny();
   const safe=new Headers(headers);
   for(const name of ['Content-Type','Content-Disposition','Content-Length']){const value=result.headers.get(name);if(value!==null)safe.set(name,value);}
   return new Response(result.body,{status:result.status,headers:safe});
  }catch{return deny();}
 };
}
