import {allowCrmChain,allowExternalChain,verifySyntheticSeller,verifyChainResponse,fixtureChain} from './synthetic-chain-acceptance.mjs';
import {allowSyntheticLegal,syntheticLegal,syntheticLegalHash,syntheticLegalPaths,syntheticDocuments,syntheticObjectSelection,syntheticObjectId} from './synthetic-legal-acceptance.mjs';
import {closedCrmFixture,closedCrmReadPaths,allowClosedCrmRead} from './closed-crm-read-acceptance.mjs';
import {createHmac,X509Certificate} from 'node:crypto';
import {isIP} from 'node:net';

// This is the reviewed, isolated rehearsal pair only. Never accept a DSN,
// infer a production target, reuse the existing CRM project or turn on LOGIN.
const CRM='omdxaxicsolspjzbsjfb', EXTERNAL='qjidjzhqftohhfuqlsbj';
const RESERVED=['vyjocdlwfxrblusfngfq','xfygspvpeugxowxbcvnm','ljudxyrqoifhfikueric'];
const RESERVED_PROJECT='prj_oU7EipRl3D0tgO8RN1Wowv2rHhbh';
const BRANCH='feat/investeerdersportal-fundering';
const liveOrigins=['https://bitovastgoed.nl','https://www.bitovastgoed.nl','https://bitovastgoed.vercel.app'];
const hostPattern=/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.vercel\.app$/;
const projectPattern=/^prj_[A-Za-z0-9]{10,80}$/;
const shaPattern=/^[a-f0-9]{40}$/;
const hex=/^[a-f0-9]{64}$/;
export const HOSTED_HTTP_KINDS=Object.freeze(['status','live','session','budget','offer','action','terms','onboarding','receipt','history','account','legal','mandate','seller','publication','followup','preferences']);
export const HOSTED_EXTERNAL_PATHS=Object.freeze([
 '/api/portal/account/status','/api/portal/aanbod','/api/portal/aanbod/detail',
 '/api/portal/aanbod/brochure','/api/portal/aanbod/media','/api/portal/voorwaarden',
 '/api/portal/akkoorden/registratie','/api/portal/akkoorden/registratie-pdf',
 '/api/portal/akkoorden/platform','/api/portal/akkoorden/platform-pdf',
 '/api/portal/akkoorden/object','/api/portal/akkoorden/historie',
 '/api/portal/akkoorden/bewijs-pdf','/api/portal/voorkeuren','/api/verkoper/mandaat'
]);
export const HOSTED_MAX_BYTES=4_000_000;
const own=(o,k)=>Object.hasOwn(o,k);
const record=o=>o&&typeof o==='object'&&!Array.isArray(o);
const keys=(o,list)=>record(o)&&Object.keys(o).length===list.length&&list.every(k=>own(o,k));
const secret=(s,p)=>typeof s==='string'&&p.test(s);
const deny=(status=503)=>new Response(JSON.stringify({ok:false}),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
 'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'
}});
function fail(reason='configuration'){throw Error('Connect hosted preview configuration rejected: '+reason);}
// Fixed diagnostic categories only; no request headers, tokens, payloads, database
// errors or identifiers. Only the exact isolated owner acceptance deployments.
function acceptanceDiagnostic(env,surface,stage,status){
 const active=surface==='crm'?env.VERCEL_PROJECT_ID==='prj_yqF0AaRVQoEIFSI5ggpds58pEkyM'&&env.BITO_CONNECT_CRM_ACCEPTANCE_ENABLED==='true':env.VERCEL_PROJECT_ID==='prj_c1Y9znOjf4LXIJlig25Kzpugs445'&&env.BITO_CONNECT_EXTERNAL_ACCEPTANCE_ENABLED==='true';
 if(active&&env.VERCEL_ENV==='preview'&&env.VERCEL_TARGET_ENV==='preview')console.info('CONNECT_ACCEPTANCE',surface,stage,status);
}
function acceptanceDeny(env,surface,stage,status=503){acceptanceDiagnostic(env,surface,stage,status);return deny(status);}

export function assertHostedPreviewIdentity(env){
 if(env.VERCEL!=='1'||env.VERCEL_ENV!=='preview'||env.VERCEL_TARGET_ENV!=='preview'||
    env.VERCEL_GIT_PROVIDER!=='github'||env.VERCEL_GIT_REPO_OWNER!=='rlsbito90-eng'||
    env.VERCEL_GIT_REPO_SLUG!=='bitovastgoed'||env.VERCEL_GIT_COMMIT_REF!==BRANCH||
    !secret(env.BITO_CONNECT_EXPECTED_COMMIT,shaPattern)||env.VERCEL_GIT_COMMIT_SHA!==env.BITO_CONNECT_EXPECTED_COMMIT||
    !secret(env.BITO_CONNECT_VERCEL_PROJECT_ID,projectPattern)||env.VERCEL_PROJECT_ID!==env.BITO_CONNECT_VERCEL_PROJECT_ID||
    env.VERCEL_PROJECT_ID===RESERVED_PROJECT||!secret(env.VERCEL_URL,hostPattern)||
    liveOrigins.includes('https://'+env.VERCEL_URL)||env.VERCEL_URL===env.VERCEL_PROJECT_PRODUCTION_URL)fail();
 return 'https://'+env.VERCEL_URL;
}
function readHostedDbCredentials(env,inventory){
 if(!secret(env.BITO_CONNECT_INGRESS_HMAC_KEY,hex))fail();
 const fields={
  crmPublishableKey:'BITO_CONNECT_CRM_PUBLISHABLE_KEY',
  externalPublishableKey:'BITO_CONNECT_EXTERNAL_PUBLISHABLE_KEY',
  externalSecret:'BITO_CONNECT_EXTERNAL_SECRET',
  crmCA:'BITO_CONNECT_CRM_CA',
  externalCA:'BITO_CONNECT_EXTERNAL_CA',
  passwords:'BITO_CONNECT_PORT_PASSWORDS'
 };
 let raw;
 try{
  if(env.BITO_CONNECT_STAGING_CONFIG!==undefined){
   if(Object.values(fields).some(k=>env[k]!==undefined)||typeof env.BITO_CONNECT_STAGING_CONFIG!=='string'||env.BITO_CONNECT_STAGING_CONFIG.length>150000)fail();
   raw=JSON.parse(env.BITO_CONNECT_STAGING_CONFIG);
  }else{
   if(Object.values(fields).some(k=>typeof env[k]!=='string'||!env[k]||env[k].length>20000))fail();
   raw=Object.fromEntries(Object.entries(fields).map(([field,key])=>[field,env[key]]));
   raw.passwords=JSON.parse(raw.passwords);
  }
 }catch{fail();}
 // Configuration errors identify only the failed contract; never log values.
 if(!keys(raw,['crmPublishableKey','externalPublishableKey','externalSecret','crmCA','externalCA','passwords']))fail('credential-bundle-shape');
 if(!keys(raw.passwords,HOSTED_HTTP_KINDS))fail('database-password-inventory');
 if(!secret(raw.crmPublishableKey,/^sb_publishable_[A-Za-z0-9_-]+$/))fail('crm-publishable-key-format');
 if(!secret(raw.externalPublishableKey,/^sb_publishable_[A-Za-z0-9_-]+$/))fail('external-publishable-key-format');
 if(raw.crmPublishableKey===raw.externalPublishableKey)fail('distinct-publishable-keys-required');
 if(!secret(raw.externalSecret,/^sb_secret_[A-Za-z0-9_-]+$/))fail('external-secret-key-format');
 if(new Set(Object.values(raw.passwords)).size!==HOSTED_HTTP_KINDS.length)fail('distinct-database-passwords-required');
 if(Object.values(raw.passwords).some(p=>!secret(p,/^[a-f0-9]{64}$/)))fail('database-password-format');
 for(const ca of [raw.crmCA,raw.externalCA]){
  if(typeof ca!=='string'||ca.length>20000||!ca.startsWith('-----BEGIN CERTIFICATE-----'))fail();
  try{if(!new X509Certificate(ca).ca)fail();}catch{fail();}
 }

 const poolerPattern=/^aws-[0-9]+-eu-north-1\.pooler\.supabase\.com$/;
 const crmPooler=env.BITO_CONNECT_CRM_POOLER_HOST,externalPooler=env.BITO_CONNECT_EXTERNAL_POOLER_HOST;
 const pooled=crmPooler!==undefined||externalPooler!==undefined;
 const mode=env.BITO_CONNECT_POOLER_MODE??'session';
 if(!['session','transaction'].includes(mode)||(mode==='transaction'&&!pooled))fail('pooler-mode');
 if(pooled&&(!secret(crmPooler,poolerPattern)||!secret(externalPooler,poolerPattern)))fail();
 const common={environment:'staging',enabled:true,projectRef:CRM,externalProjectRef:EXTERNAL,
  reservedProjectRefs:[...RESERVED],approvedStagingProjectRefs:[CRM,EXTERNAL],port:mode==='transaction'?6543:5432,database:'postgres'};
 const configs=Object.fromEntries(HOSTED_HTTP_KINDS.map(k=>{
  const role=inventory?.[k]?.role;
  if(!secret(role,/^bito_portal_[a-z_]+$/))fail();
  const project=k==='session'?EXTERNAL:CRM;
  return [k,{...common,host:pooled?(k==='session'?externalPooler:crmPooler):'db.'+project+'.supabase.co',
   ...(pooled?{transport:mode==='transaction'?'transaction-pooler':'session-pooler'}:{}),
   user:pooled?role+'.'+project:role,password:raw.passwords[k],ca:k==='session'?raw.externalCA:raw.crmCA}];
 }));
 if(new Set(Object.values(configs).map(c=>c.user)).size!==HOSTED_HTTP_KINDS.length)fail();
 return {raw,configs};
}
export function readHostedPreviewEnv(env,inventory){
 const portal=assertHostedPreviewIdentity(env);
 if(env.BITO_CONNECT_HOSTING_ENABLED!=='true')fail();
 const crmOrigin=env.BITO_CONNECT_CRM_PREVIEW_ORIGIN;
 if(typeof crmOrigin!=='string'||!crmOrigin.startsWith('https://')||!hostPattern.test(crmOrigin.slice(8))||
    crmOrigin===portal||liveOrigins.includes(crmOrigin)||crmOrigin==='https://'+env.VERCEL_PROJECT_PRODUCTION_URL)fail();
 const {raw,configs}=readHostedDbCredentials(env,inventory);
 return hostedComposition(env,portal,crmOrigin,raw,configs);
}
function hostedComposition(env,portal,crmOrigin,raw,configs){
 const config={environment:'staging',enabled:true,origins:{portal,seller:portal,crm:crmOrigin},
  productionOrigins:[...liveOrigins],databaseProjectRef:CRM,reservedProjectRefs:[...RESERVED],approvedStagingProjectRefs:[CRM,EXTERNAL],
  crm:{projectRef:CRM,publishableKey:raw.crmPublishableKey},
  external:{projectRef:EXTERNAL,publishableKey:raw.externalPublishableKey,serverSecret:raw.externalSecret}};
 return {config,configs,ingressKey:env.BITO_CONNECT_INGRESS_HMAC_KEY};
}
function normalizedIp(value){
 if(typeof value!=='string'||value.includes(',')||value.includes('%')||value.trim()!==value)return null;
 const n=isIP(value);
 if(n===4)return value;
 if(n===6){try{return new URL('http://['+value+']/').hostname.slice(1,-1);}catch{return null;}}
 return null;
}
// Only called in the exact Vercel preview after platform/deployment checks.
// Vercel's edge overwrites x-vercel-forwarded-for; never fall back to
// x-forwarded-for or x-real-ip. Still verify spoof rejection on actual ingress.
export function makeHostedClientKey(origin,key){
 return async request=>{
  if(new URL(request.url).origin!==origin||request.headers.get('x-vercel-deployment-url')!==new URL(origin).host)return null;
  const ip=normalizedIp(request.headers.get('x-vercel-forwarded-for'));
  return ip?createHmac('sha256',Buffer.from(key,'hex')).update('bito-connect-ingress-v1\0'+ip).digest('hex'):null;
 };
}
async function boundedResponse(r){
 if(!r.body)return r;
 const length=r.headers.get('Content-Length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>HOSTED_MAX_BYTES)){
  await r.body.cancel().catch(()=>{});return deny(413);
 }
 const reader=r.body.getReader(), chunks=[];
 let n=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;
   if(n>HOSTED_MAX_BYTES){await reader.cancel();return deny(413);}chunks.push(value);
  }
 }finally{reader.releaseLock();}
 if(length!==null&&Number(length)!==n)return deny();
 const headers=new Headers(r.headers);headers.set('Content-Length',String(n));
 headers.set('Cache-Control','private, no-store');
 return new Response(Buffer.concat(chunks,n),{status:r.status,headers});
}
// No route is enabled by importing this module. All DB clients are lazily
// constructed only after a real request satisfies deployment and ingress checks.
export function readExternalAcceptanceScope(env,now=Date.now()){
 if(env.BITO_CONNECT_EXTERNAL_ACCEPTANCE_ENABLED!=='true'){
  if(env.VERCEL_PROJECT_ID===CONNECT_PROJECT)fail();
  return null;
 }
 const subject=env.BITO_CONNECT_EXTERNAL_ACCEPTANCE_SUBJECT;
 const expires=Date.parse(env.BITO_CONNECT_EXTERNAL_ACCEPTANCE_EXPIRES??'');
 if(env.VERCEL_PROJECT_ID!==CONNECT_PROJECT||!secret(subject,fixtureUuid)||!Number.isFinite(expires)||expires<=now||expires-now>24*60*60*1000)fail();
 const version=env.BITO_CONNECT_EXTERNAL_ACCEPTANCE_NDA_VERSION,hash=env.BITO_CONNECT_EXTERNAL_ACCEPTANCE_NDA_HASH;
 if((version!==undefined||hash!==undefined)&&(!secret(version,fixtureUuid)||!secret(hash,hex)))fail();
 const chain=env.BITO_CONNECT_EXTERNAL_ACCEPTANCE_CHAIN_ENABLED==='true';
 if(chain&&version&&hash!==syntheticLegalHash)fail();
 return {subject,expires,...(chain?{chain:true,registration:{...(version?{version}:{}),hash:syntheticLegalHash}}:version?{registration:{version,hash}}:{})};
}
const syntheticRegistrationParty=Object.freeze({naam:'SYNTHETISCH - Connect testinvesteerder',adres:'Teststraat 1 0000 XX Testplaats',land:'NL',registratienummer:'TEST-INV-001',vertegenwoordiger:'Fictieve Investeerder'});
// Some hosting adapters represent a bodyless POST as an empty stream rather
// than null. Require actual zero bytes; never accept JSON or any other payload
// on these read-only commands. No changes to origin or identity verification.
async function emptyAcceptanceBody(request){
 const length=request.headers.get('Content-Length');
 if(length!==null&&length!=='0')return false;
 if(!request.body)return true;
 const reader=request.clone().body.getReader();
 try{
  for(let i=0;i<4;i++){const {done,value}=await reader.read();if(done)return true;if(value?.byteLength){void reader.cancel();return false;}}
  void reader.cancel();return false;
 }catch{return false;}finally{reader.releaseLock();}
}
async function allowExternalAcceptanceCommand(request,scope,url){
 if(url.pathname==='/api/portal/account/status')return !url.search&&await emptyAcceptanceBody(request);
 if(['/api/portal/aanbod','/api/portal/aanbod/detail'].includes(url.pathname))return scope.chain===true&&allowExternalChain(url,null)&&await emptyAcceptanceBody(request);
 if(!request.body)return false;
 if(request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase()!=='application/json')return false;
 if(url.pathname!=='/api/portal/akkoorden/registratie'&&!scope.chain)return false;
 const reader=request.clone().body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 let size=0,body='';
 try{
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){void reader.cancel();return false;}body+=decoder.decode(value,{stream:true});}
  const cmd=JSON.parse(body+decoder.decode());
  if(url.pathname!=='/api/portal/akkoorden/registratie')return scope.chain===true&&allowExternalChain(url,cmd);
  if(url.search||!scope.registration)return false;
  if(keys(cmd,['actie'])&&cmd.actie==='lezen')return true;
  return keys(cmd,['actie','versie','hash','accountRevision','partij','bevoegd','akkoord'])&&cmd.actie==='bevestigen'&&secret(cmd.versie,fixtureUuid)&&(!scope.registration.version||cmd.versie===scope.registration.version)&&cmd.hash===scope.registration.hash&&cmd.accountRevision===0&&cmd.bevoegd===true&&cmd.akkoord===true&&keys(cmd.partij,Object.keys(syntheticRegistrationParty))&&Object.entries(syntheticRegistrationParty).every(([k,v])=>cmd.partij[k]===v);
 }catch{return false;}finally{reader.releaseLock();}
}
export function readHostedExternalBrowserConfig(env,inventory){
 if(env.BITO_CONNECT_EXTERNAL_ACCEPTANCE_ENABLED!=='true')return null;
 const scope=readExternalAcceptanceScope(env);
 const {config}=readHostedPreviewEnv(env,inventory);
 return {url:'https://'+config.external.projectRef+'.supabase.co',publishableKey:config.external.publishableKey,...(scope.registration?{registration:{...scope.registration,party:syntheticRegistrationParty}}:{}),...(scope.chain?{chain:{publicationId:fixtureChain.publicationId,revision:fixtureChain.revision,content:fixtureChain.content,sellerName:fixtureChain.sellerName,sellerSnapshot:fixtureChain.sellerSnapshot,bidId:fixtureChain.bidId,hashes:fixtureChain.hashes}}:{})};
}
export function makeHostedPreviewFetch({env,inventory,createDbs,compose,createAcceptanceVerifier,now=Date.now}){
 let runtime,verifyAcceptance,sellerDb;
 return async request=>{
  try{
   if(env.BITO_CONNECT_HOSTING_ENABLED!=='true')return deny();
   const origin=assertHostedPreviewIdentity(env);
   const url=new URL(request.url);
   if(url.origin!==origin||!HOSTED_EXTERNAL_PATHS.includes(url.pathname))return deny(404);
   if(request.method!=='POST')return deny(405);
   if(request.headers.get('Origin')!==origin)return acceptanceDeny(env,'portal','origin',403);
   if(request.headers.get('x-vercel-deployment-url')!==url.host)return acceptanceDeny(env,'portal','deployment-header',403);
   if(!normalizedIp(request.headers.get('x-vercel-forwarded-for')))return acceptanceDeny(env,'portal','ingress',403);
   const scope=readExternalAcceptanceScope(env,now());
   if(scope&&(!createAcceptanceVerifier||!await allowExternalAcceptanceCommand(request,scope,url)))return acceptanceDeny(env,'portal','command-scope',403);
   const bearer=request.headers.get('Authorization')??'',seller=scope?.chain===true&&url.pathname==='/api/verkoper/mandaat';
   if(scope&&(seller?!/^Bearer [0-9a-f]{64}$/.test(bearer):(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(bearer)||bearer.length>8199)))return acceptanceDeny(env,'portal','identity',401);
   if(!runtime){
    const {config,configs,ingressKey}=readHostedPreviewEnv(env,inventory);
    const db=await createDbs(configs);
    try{if(scope)verifyAcceptance=createAcceptanceVerifier(config,db.dbs,scope);sellerDb=db.dbs.seller;runtime=compose(config,db.dbs,makeHostedClientKey(origin,ingressKey));}
    catch(e){await db.close?.();throw e;}
   }
   if(scope&&(seller?await verifySyntheticSeller(request,sellerDb)!==true:await verifyAcceptance(bearer.slice(7))!==true))return acceptanceDeny(env,'portal','identity',401);
   if(scope&&now()>=scope.expires-30000)return deny(503);
   // The scoped command gate already proved zero bytes for these read-only
   // POST routes. Normalize only that verified empty stream to the null body
   // required by the downstream offer adapter. Preserve all verified headers.
   const bodyless=scope&&['/api/portal/account/status','/api/portal/aanbod','/api/portal/aanbod/detail'].includes(url.pathname);
   const downstream=bodyless&&request.body!==null?new Request(request.url,{method:request.method,headers:request.headers,signal:request.signal}):request;
   const response=await boundedResponse(await runtime(downstream));
   if(!response.ok)acceptanceDiagnostic(env,'portal','runtime',response.status);
   return scope?.chain&&!await verifyChainResponse(url.pathname,response)?deny(503):response;
  }catch{return deny();}
 };
}

/** Temporary protected, no-data connection rehearsal. Only the two least-
 * privilege ports in one fixed group may be opened; never run business queries, and never
 * expose connection strings, SQL errors or secrets. Both app flags stay off.
 */
export function makeHostedConnectionProbe({env,inventory,createDb}){
 return async request=>{
  try{
   if(env.BITO_CONNECT_CONNECTION_PROBE_ENABLED!=='true'||
      env.BITO_CONNECT_HOSTING_ENABLED!=='false'||env.BITO_CONNECT_BROWSER_AUTH_ENABLED!=='false')return deny();
   const origin=assertHostedPreviewIdentity(env),url=new URL(request.url);
   if(url.origin!==origin||url.pathname!=='/api/portal/connection-check')return deny(404);
   if(request.method!=='GET')return deny(405);
   const group=url.searchParams.get('group');
   const groups=Object.freeze({
    baseline:['status','session'],access:['live','budget','offer','action'],
    legal:['terms','onboarding','receipt','history'],admin:['account','legal','mandate','seller'],
    workspace:['publication','followup','preferences']
   });
   if(url.search&&(url.searchParams.size!==1||!Object.hasOwn(groups,group??'')))return deny(405);
   const selected=groups[group??'baseline'];
   const {configs}=readHostedDbCredentials(env,inventory);
   if(selected.some(k=>!['session-pooler','transaction-pooler'].includes(configs[k].transport)))return deny();
   const results={};
   for(const kind of selected){
    let db;
    try{db=createDb(kind,configs[kind]);await db.probeConnection();results[kind]='verified';}
    catch(e){const code=e?.code;results[kind]=['28P01','28000','53300','57P03','ETIMEDOUT','ECONNREFUSED','ECONNRESET','ENETUNREACH','CONNECT_TIMEOUT','UNABLE_TO_VERIFY_LEAF_SIGNATURE','SELF_SIGNED_CERT_IN_CHAIN','ERR_TLS_CERT_ALTNAME_INVALID'].includes(code)?code:'failed';}
    finally{try{await db?.close();}catch{}}
   }
   const ok=Object.values(results).every(r=>r==='verified');
   return new Response(JSON.stringify({ok,results}),{status:ok?200:503,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});
  }catch{return deny();}
 };
}

/** A separately deployed management surface. No internal routes are added to
 * the public Connect deployment. The original CRM project is always excluded.
 */
export const HOSTED_INTERNAL_PATHS=Object.freeze(["/api/internal/connect/accounts","/api/internal/connect/onboarding-review","/api/internal/connect/publicatie","/api/internal/connect/voorwaardenhistorie","/api/internal/connect/interesse","/api/internal/connect/mandaatlink","/api/internal/connect/templates","/api/internal/connect/documenten","/api/internal/connect/relatieakkoorden","/api/internal/connect/relatieakkoord-pdf","/api/internal/connect/document-pdf","/api/internal/connect/objectvoorwaarden","/api/internal/connect/platform-activering","/api/internal/connect/contacttoegang"]);
const CONNECT_PROJECT='prj_c1Y9znOjf4LXIJlig25Kzpugs445';
export function assertHostedCrmPreviewIdentity(env){
 const id=env.BITO_CONNECT_CRM_VERCEL_PROJECT_ID;
 if(!secret(id,projectPattern)||id===CONNECT_PROJECT||id===RESERVED_PROJECT||
    env.BITO_CONNECT_VERCEL_PROJECT_ID!==undefined||env.BITO_CONNECT_HOSTING_ENABLED!=='false'||
    env.BITO_CONNECT_BROWSER_AUTH_ENABLED!=='false'||env.BITO_CONNECT_CONNECTION_PROBE_ENABLED==='true')fail();
 return assertHostedPreviewIdentity({...env,BITO_CONNECT_VERCEL_PROJECT_ID:id});
}
export function readHostedCrmEnv(env,inventory){
 const crm=assertHostedCrmPreviewIdentity(env);
 if(env.BITO_CONNECT_CRM_HOSTING_ENABLED!=='true')fail();
 const portal=env.BITO_CONNECT_PORTAL_PREVIEW_ORIGIN;
 if(typeof portal!=='string'||!portal.startsWith('https://')||!hostPattern.test(portal.slice(8))||
    portal===crm||liveOrigins.includes(portal)||portal==='https://'+env.VERCEL_PROJECT_PRODUCTION_URL)fail();
 const {raw,configs}=readHostedDbCredentials(env,inventory);
 return hostedComposition(env,portal,crm,raw,configs);
}

const CRM_ACCEPTANCE_PROJECT='prj_yqF0AaRVQoEIFSI5ggpds58pEkyM';
const fixtureUuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export function readCrmAcceptanceScope(env,now=Date.now()){
 const readonly=env.BITO_CONNECT_CRM_READONLY_ACCEPTANCE_ENABLED==='true';
 if(env.BITO_CONNECT_CRM_ACCEPTANCE_ENABLED!=='true'){
  if(readonly||env.VERCEL_PROJECT_ID===CRM_ACCEPTANCE_PROJECT)fail();
  return null;
 }
 const subject=env.BITO_CONNECT_CRM_ACCEPTANCE_SUBJECT,externalSubject=env.BITO_CONNECT_EXTERNAL_ACCEPTANCE_SUBJECT,objectId=env.BITO_CONNECT_CRM_FIXTURE_OBJECT_ID;
 const expires=Date.parse(env.BITO_CONNECT_CRM_ACCEPTANCE_EXPIRES??'');
 if(![subject,externalSubject,objectId].every(v=>secret(v,fixtureUuid))||subject===externalSubject||
    !Number.isFinite(expires)||expires<=now||expires-now>24*60*60*1000)fail();
 // A separate immutable post-acceptance review mode must never coexist
 // with either write-enabled synthetic acceptance scope.
 if(readonly){
  if(env.VERCEL_PROJECT_ID!==closedCrmFixture.project||subject!==closedCrmFixture.subject||externalSubject!==closedCrmFixture.externalSubject||objectId!==closedCrmFixture.objectId||env.BITO_CONNECT_CRM_ACCEPTANCE_CHAIN_ENABLED!=='false'||env.BITO_CONNECT_CRM_ACCEPTANCE_LEGAL_ENABLED!=='false')fail('closed-crm-read-scope');
  return {subject,externalSubject,objectId,expires,readonly:true};
 }
 const editConceptId=env.BITO_CONNECT_CRM_ACCEPTANCE_EDIT_CONCEPT_ID;
 if(editConceptId!==undefined&&!secret(editConceptId,fixtureUuid))fail();
 const version=env.BITO_CONNECT_CRM_ACCEPTANCE_NDA_VERSION,hash=env.BITO_CONNECT_CRM_ACCEPTANCE_NDA_HASH;
 if((version!==undefined||hash!==undefined)&&(!secret(version,fixtureUuid)||!secret(hash,hex)))fail();
 const legal=env.BITO_CONNECT_CRM_ACCEPTANCE_LEGAL_ENABLED==='true',chain=env.BITO_CONNECT_CRM_ACCEPTANCE_CHAIN_ENABLED==='true';
 if(legal&&env.VERCEL_PROJECT_ID!==CRM_ACCEPTANCE_PROJECT)fail();
 if(chain&&(!legal||objectId!==syntheticObjectId||version&&hash!==syntheticLegalHash))fail();
 return {subject,externalSubject,objectId,expires,...(editConceptId?{editConceptId}:{}),...(chain?{chain:true,review:{...(version?{version}:{}),hash:syntheticLegalHash}}:version?{review:{version,hash}}:{}),...(legal?{legal:true}:{})};
}
async function allowAcceptanceCommand(request,scope){
 if(request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase()!=='application/json'||!request.body)return false;
 const path=new URL(request.url).pathname;
 if(!(scope.readonly?closedCrmReadPaths:['/api/internal/connect/accounts','/api/internal/connect/publicatie','/api/internal/connect/onboarding-review','/api/internal/connect/mandaatlink','/api/internal/connect/interesse',...syntheticLegalPaths]).includes(path))return false;
 const reader=request.clone().body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 let size=0,body='';
 try{
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1024){void reader.cancel();return false;}body+=decoder.decode(value,{stream:true});}
  const cmd=JSON.parse(body+decoder.decode());
  if(scope.readonly===true)return allowClosedCrmRead(path,cmd);
  if(syntheticLegalPaths.includes(path))return scope.legal===true&&allowSyntheticLegal(path,cmd,scope.chain===true);
  if(scope.chain===true&&allowCrmChain(path,cmd))return true;
  if(path.endsWith('/accounts'))return keys(cmd,['actie','cursor'])&&cmd.actie==='lezen'&&cmd.cursor===null;
  if(path.endsWith('/onboarding-review')){
   if(!scope.review||!secret(cmd?.accountId,fixtureUuid))return false;
   if(keys(cmd,['actie','accountId'])&&cmd.actie==='lezen')return true;
   return keys(cmd,['actie','accountId','expectedRevision','bewijs','relatieId','contactpersoonId','partij','bevoegdheidGecontroleerd','partijGecontroleerd','referentie'])&&cmd.actie==='goedkeuren'&&cmd.expectedRevision===0&&secret(cmd.bewijs,fixtureUuid)&&cmd.relatieId==='b1700000-0000-4000-8000-000000000010'&&cmd.contactpersoonId==='b1700000-0000-4000-8000-000000000011'&&cmd.bevoegdheidGecontroleerd===true&&cmd.partijGecontroleerd===true&&cmd.referentie==='SYNTHETISCH - technische acceptatie'&&keys(cmd.partij,Object.keys(syntheticRegistrationParty))&&Object.entries(syntheticRegistrationParty).every(([k,v])=>cmd.partij[k]===v);
  }
  if(!path.endsWith('/publicatie')||cmd?.objectId!==scope.objectId)return false;
  if(keys(cmd,['actie','objectId'])&&['lezen','aanmaken'].includes(cmd.actie))return true;
  // One explicit revision-0 edit of the separately configured synthetic concept. Never publish or grant access.
  if(!scope.editConceptId||!keys(cmd,['actie','objectId','id','expectedRevision','wijzigingen'])||cmd.actie!=='opslaan'||cmd.id!==scope.editConceptId||cmd.expectedRevision!==0)return false;
  const w=cmd.wijzigingen,i=w?.inhoud;
  return keys(w,['niveau','inhoud','teaser','relatieMachtigingen','accountMachtigingen'])&&w.niveau==='besloten'&&w.teaser===null&&Array.isArray(w.relatieMachtigingen)&&w.relatieMachtigingen.length===0&&Array.isArray(w.accountMachtigingen)&&w.accountMachtigingen.length===0&&keys(i,['titel','regio','vastgoedtype','samenvatting','vraagprijs','jaarhuur','oppervlakte','verhuursituatie','strategie'])&&i.titel==='Fictieve acceptatiepropositie'&&i.regio==='Testregio'&&i.vastgoedtype==='Bedrijfsruimte'&&i.samenvatting==='Uitsluitend fictieve testgegevens.'&&i.vraagprijs===500000&&i.jaarhuur===40000&&i.oppervlakte===250&&i.verhuursituatie===null&&i.strategie===null;
 }catch{return false;}finally{reader.releaseLock();}
}

export function readHostedCrmBrowserConfig(env,inventory){
 if(env.BITO_CONNECT_CRM_BROWSER_ENABLED!=='true')return null;
 const {config}=readHostedCrmEnv(env,inventory);
 const scope=readCrmAcceptanceScope(env);
 if(!secret(env.BITO_CONNECT_CRM_FIXTURE_OBJECT_ID,/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/))fail();
 return {url:'https://'+config.crm.projectRef+'.supabase.co',publishableKey:config.crm.publishableKey,
  fixtureObjectId:env.BITO_CONNECT_CRM_FIXTURE_OBJECT_ID,...(scope?.legal?{legal:{...syntheticLegal,hash:syntheticLegalHash},documents:scope.chain?syntheticDocuments:[syntheticDocuments[0]]}:{}),...(scope?.chain?{chain:{...fixtureChain,selection:syntheticObjectSelection}}:{}),...(scope?.editConceptId?{editConceptId:scope.editConceptId}:{}),...(scope?.review?{review:{...scope.review,party:syntheticRegistrationParty,relationId:'b1700000-0000-4000-8000-000000000010',contactId:'b1700000-0000-4000-8000-000000000011'}}:{})};
}
export function makeHostedCrmFetch({env,inventory,createDbs,compose,createAcceptanceVerifier,now=Date.now}){
 let runtime,verifyAcceptance;
 return async request=>{
  let requestDb;
  try{
   if(env.BITO_CONNECT_CRM_HOSTING_ENABLED!=='true')return deny();
   const origin=assertHostedCrmPreviewIdentity(env),url=new URL(request.url);
   if(url.origin!==origin||!HOSTED_INTERNAL_PATHS.includes(url.pathname)||url.search)return deny(404);
   if(request.method!=='POST')return deny(405);
   if(request.headers.get('Origin')!==origin)return acceptanceDeny(env,'crm','origin',403);
   if(request.headers.get('x-vercel-deployment-url')!==url.host)return acceptanceDeny(env,'crm','deployment-header',403);
   if(!normalizedIp(request.headers.get('x-vercel-forwarded-for')))return acceptanceDeny(env,'crm','ingress',403);
   if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(request.headers.get('Authorization')??'')||
      (request.headers.get('Authorization')??'').length>8199)return acceptanceDeny(env,'crm','identity',401);
   const scope=readCrmAcceptanceScope(env,now());
   if(scope&&(!createAcceptanceVerifier||!await allowAcceptanceCommand(request,scope)))return acceptanceDeny(env,'crm','command-scope',403);
   let activeRuntime=runtime,activeVerifier=verifyAcceptance;
   // The read-only review hits separate Vercel functions. Do not retain
   // their role pools across requests; the response is fully buffered below.
   // Preserve the established write-enabled acceptance path unchanged.
   if(scope?.readonly){
    const {config,configs,ingressKey}=readHostedCrmEnv(env,inventory);
    requestDb=await createDbs(configs);
    activeVerifier=createAcceptanceVerifier(config,requestDb.dbs,scope);
    activeRuntime=compose(config,requestDb.dbs,makeHostedClientKey(origin,ingressKey));
   }else if(!runtime){
    const {config,configs,ingressKey}=readHostedCrmEnv(env,inventory);
    const db=await createDbs(configs);
    try{
     if(scope)verifyAcceptance=createAcceptanceVerifier(config,db.dbs,scope);
     runtime=compose(config,db.dbs,makeHostedClientKey(origin,ingressKey));
     activeRuntime=runtime;activeVerifier=verifyAcceptance;
    }catch(e){await db.close?.();throw e;}
   }
   if(scope&&await activeVerifier(request.headers.get('Authorization').slice(7),request)!==true)return acceptanceDeny(env,'crm','identity',401);
   // Auth and connection setup can cross the deadline. Reject before dispatch,
   // and reserve 30 seconds for an in-flight command; never replay a write.
   if(scope&&now()>=scope.expires-30000)return deny(503);
   const response=await boundedResponse(await activeRuntime(request));
   if(!response.ok)acceptanceDiagnostic(env,'crm','runtime',response.status);
   return response;
  }catch{return deny();}
  finally{
   if(requestDb)try{await requestDb.close?.();}catch{acceptanceDiagnostic(env,'crm','connection-cleanup',503);}
  }
 };
}
