// Production CRM entry. The approved target and edge review remain independent
// source-controlled gates. The runtime assembly is tested with synthetic ports.
import {createClient} from '@supabase/supabase-js';
import {maakCompleteFreshInternalComposition,type InternalHttpDbs,type BrokerageInternalPorts} from '../src/lib/portal/server/connectInternalComposition';
import {APPROVED_INTERNAL_TARGET,validateInternalRelease,createInternalProductionDbFactories} from '../portal-server/production-internal-db.mjs';
import {createSellerProductionDb} from '../portal-server/v3-production-seller-db.mjs';
import {createRoleSessionProductionDbFactories} from '../portal-server/production-role-session-db.mjs';
import {createBrokerageProductionDbFactories} from '../portal-server/production-brokerage-db.mjs';
import {APPROVED_PRODUCTION_IDENTITY} from '../portal-server/production-boundary.mjs';
import {makeInternalIngressKey} from '../portal-server/internal-ingress.mjs';
import {productionEdgeReview} from '../portal-server/internal-production-edge-review.mjs';
import {typedRuntimeReleaseEnabled,PILOT_DOCUMENT_REVIEW_APPROVED} from '../portal-server/production-typed-runtime-queries.mjs';

type Env=Record<string,string|undefined>;
type Release={crmOrigin:string;crmProjectRef:string;externalProjectRef:string;commit?:string;slot?:'legacy'|'durable-v2'};
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const unavailable=()=>new Response(JSON.stringify({ok:false}),{status:503,headers});
// Same CRM project: six hosted Preview spoofing cases passed; Vercel's
// documented edge header behavior supports this adapter. Before promotion,
// the final exact Production deployment must pass the same six cases.
const APPROVED_INTERNAL_EDGE=true;
// Closed storage installed and verified. Candidate source gate only; exact
// deployment pin and explicit deployment environment flag are still required.
export const OPERATOR_PROFILE_PRODUCTION_APPROVED=true;
export function makeReviewedInternalRuntime(env:Env,release:Release,createDbs:()=>InternalHttpDbs,edgeVerified:boolean,slot:'legacy'|'durable-v2'='legacy',brokerageProduction?:()=>BrokerageInternalPorts,roleDraftProduction?:()=>BrokerageInternalPorts,operatorProduction=false,typedRuntimeProduction=false,sellerWorkspace?:{db:{query:(sql:string,values:readonly unknown[])=>Promise<{rows:readonly unknown[]}>}}){
 if(typedRuntimeProduction&&(!typedRuntimeReleaseEnabled(env,release)||operatorProduction||roleDraftProduction||brokerageProduction||slot!=='durable-v2'))throw Error('Typed runtime production is closed');
 if(operatorProduction&&(roleDraftProduction||brokerageProduction||slot!=='durable-v2'))throw Error('Operator profile requires isolated durable-v2 runtime');
 if(roleDraftProduction&&(brokerageProduction||slot!=='durable-v2'))throw Error('Role concept requires isolated durable-v2 runtime');
 if(brokerageProduction&&slot!=='durable-v2')throw Error('Commercial register requires durable-v2');
 if(!edgeVerified||release.crmOrigin!==APPROVED_PRODUCTION_IDENTITY.crmOrigin||release.crmProjectRef!==APPROVED_PRODUCTION_IDENTITY.crmProjectRef||release.externalProjectRef!==APPROVED_PRODUCTION_IDENTITY.externalProjectRef)throw Error('Invalid internal runtime identity');
 const crmKey=env.BITO_CONNECT_INTERNAL_CRM_PUBLISHABLE_KEY??'';
 const directorySecret=env.BITO_CONNECT_INTERNAL_DIRECTORY_SECRET??'';
 const ingressSecret=env.BITO_CONNECT_INTERNAL_INGRESS_SECRET??'';
 if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(crmKey)||!/^sb_secret_[A-Za-z0-9_-]+$/.test(directorySecret)||!/^[a-f0-9]{64}$/.test(ingressSecret)||env.BITO_CONNECT_PRODUCTION_EXTERNAL_SECRET!==undefined||env.BITO_CONNECT_PRODUCTION_PORT_PASSWORDS!==undefined||env.BITO_CONNECT_PORT_PASSWORDS!==undefined||Object.keys(env).some(k=>k.startsWith('BITO_CONNECT_INTERNAL_PROOF_')&&env[k]!==undefined))throw Error('Invalid internal runtime configuration');
 const directory=createClient('https://'+release.externalProjectRef+'.supabase.co',directorySecret,{
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
  global:{fetch:(input,init)=>fetch(input,{...init,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)})}
 });
 return maakCompleteFreshInternalComposition({enabled:true,crmOrigin:release.crmOrigin,sellerOrigin:APPROVED_PRODUCTION_IDENTITY.portalOrigin,crmProjectRef:release.crmProjectRef,externalProjectRef:release.externalProjectRef,crmPublishableKey:crmKey},{
  createDbs,brokerageProduction,roleDraftProduction,operatorProduction,typedRuntimeProduction,sellerWorkspace,
  lookupApplicant:async subject=>{const {data,error}=await directory.auth.admin.getUserById(subject);return error?null:data?.user??null;},
  trustedClientKey:makeInternalIngressKey({origin:release.crmOrigin,secret:ingressSecret,edgeVerified})
 },slot==='durable-v2'?'production-candidate':undefined);
}
export function makeProductionCrmEntry(env:Env){
 let handle:((r:Request)=>Promise<Response>)|undefined;
 let releaseIdentity:string|undefined;
 let roleHandle:((r:Request)=>Promise<Response>)|undefined;
 let brokerageHandle:((r:Request)=>Promise<Response>)|undefined;
 let operatorHandle:((r:Request)=>Promise<Response>)|undefined;
 let typedHandle:((r:Request)=>Promise<Response>)|undefined;
 let sellerHandle:((r:Request)=>Promise<Response>)|undefined;
 return async(r:Request)=>{
  try{
   const diagnostic=productionEdgeReview(env,r);
   if(diagnostic)return diagnostic;
   const release=validateInternalRelease(env,APPROVED_INTERNAL_TARGET);
   if(!APPROVED_INTERNAL_EDGE)return unavailable();
   const current=JSON.stringify(release);
   if(releaseIdentity&&releaseIdentity!==current)return unavailable();
   // Dedicated seller transport; a missing seller config cannot disrupt CRM.
   if(new URL(r.url).pathname==='/api/internal/connect/verkopers-review'){
    if(env.BITO_CONNECT_INTERNAL_SELLER_WORKSPACE_ENABLED!=='true'||release.slot!=='durable-v2')return unavailable();
    if(!sellerHandle){const factories=createInternalProductionDbFactories(env);sellerHandle=makeReviewedInternalRuntime(env,release,()=>factories.createDbs() as InternalHttpDbs,APPROVED_INTERNAL_EDGE,release.slot,undefined,undefined,false,false,{db:createSellerProductionDb('admin',env)});releaseIdentity=current;}
    return await sellerHandle(r);
   }
   // Source gate and exact deployment identity must both be approved.
   if(new URL(r.url).pathname==='/api/internal/connect/bedrijfsconcept'){
    if(!OPERATOR_PROFILE_PRODUCTION_APPROVED||env.BITO_CONNECT_INTERNAL_OPERATOR_PROFILE_ENABLED!=='true'||release.slot!=='durable-v2')return unavailable();
    if(!operatorHandle){
     const factories=createInternalProductionDbFactories(env);
     operatorHandle=makeReviewedInternalRuntime(env,release,()=>factories.createDbs() as InternalHttpDbs,APPROVED_INTERNAL_EDGE,release.slot,undefined,undefined,true);
     releaseIdentity=current;
    }
    return await operatorHandle(r);
   }
   // A role-transport configuration error must never interrupt existing routes.
   if(new URL(r.url).pathname==='/api/internal/connect/bemiddelingsrol'){
    if(!roleHandle){
     const roles=createRoleSessionProductionDbFactories(env);
     if(!roles)return unavailable();
     const factories=createInternalProductionDbFactories(env);
     roleHandle=makeReviewedInternalRuntime(env,release,()=>factories.createDbs() as InternalHttpDbs,APPROVED_INTERNAL_EDGE,release.slot,undefined,()=>{const p=roles.createDbs();return {readDb:p.read,writeDb:p.write};});
     releaseIdentity=current;
    }
    return await roleHandle(r);
   }
   // A bad commercial configuration must not interrupt existing CRM routes.
   if(new URL(r.url).pathname==='/api/internal/connect/commerciele-afspraken'){
    if(!brokerageHandle){
     const brokerage=createBrokerageProductionDbFactories(env);
     if(!brokerage)return unavailable();
     const factories=createInternalProductionDbFactories(env);
     brokerageHandle=makeReviewedInternalRuntime(env,release,()=>factories.createDbs() as InternalHttpDbs,APPROVED_INTERNAL_EDGE,release.slot,()=>{const p=brokerage.createDbs();return {readDb:p.read,writeDb:p.write};});
     releaseIdentity=current;
    }
    return await brokerageHandle(r);
   }
   // This separate, explicitly closed path never changes existing CRM
   // handlers when the candidate flag is absent or not authorized.
   const typedPath=['/api/internal/connect/objectvoorwaarden','/api/internal/connect/publicatie',...(PILOT_DOCUMENT_REVIEW_APPROVED?['/api/internal/connect/templates','/api/internal/connect/documenten']:[])].includes(new URL(r.url).pathname);
   if(typedPath&&env.BITO_CONNECT_INTERNAL_TYPED_RUNTIME_ENABLED==='true'){
    if(!typedRuntimeReleaseEnabled(env,release))return unavailable();
    if(!typedHandle){const factories=createInternalProductionDbFactories(env);typedHandle=makeReviewedInternalRuntime(env,release,()=>factories.createDbs() as InternalHttpDbs,APPROVED_INTERNAL_EDGE,release.slot,undefined,undefined,false,true);releaseIdentity=current;}
    return await typedHandle(r);
   }
   if(!handle){
    const factories=createInternalProductionDbFactories(env);
    handle=makeReviewedInternalRuntime(env,release,()=>factories.createDbs() as InternalHttpDbs,APPROVED_INTERNAL_EDGE,release.slot);
    releaseIdentity=current;
   }
   return await handle(r);
  }catch{return unavailable();}
 };
}
export const fetchCrmProduction=makeProductionCrmEntry(process.env);
