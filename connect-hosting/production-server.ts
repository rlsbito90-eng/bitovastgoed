// External production composition, separate from the protected preview build.
// Not deployed. The reviewed production target record is deliberately empty.
import {createAccountStatusAvailabilityDiagnostic} from './account-status-availability-diagnostic';
import {makeProductionBoundary,isSellerWorkspacePath} from '../portal-server/production-boundary.mjs';
import {maakCompleteFreshExternalComposition,assertExternalHttpPorts,type ExternalHttpDbs} from '../src/lib/portal/server/connectExternalComposition';

import {maakProductionActivationCheck,type ProductionActivationDb} from '../src/lib/portal/server/productionActivation';

import {createProductionDbFactories} from '../portal-server/production-db.mjs';
import {createSellerProductionDb} from '../portal-server/v3-production-seller-db.mjs';
import {readProductionPilotPolicy} from '../src/lib/portal/server/productionPilotPolicy';
import {readProductionRegistrationMode} from '../src/lib/portal/server/productionRegistrationMode';
import {scopePilotPublication} from '../src/lib/portal/server/pilotPublicationScope';
import {PILOT_LEGAL_STORAGE_APPROVED,readPilotLegalRelease} from '../src/lib/portal/server/pilotLegalRelease';

type Release={commit:string;crmOrigin:string;crmProjectRef:string;crmPoolerHost:string;externalProjectRef:string;externalPoolerHost:string;portalOrigin:string;projectId:string};
type Deps={
 env:Record<string,string|undefined>;
 // Must read authoritative closed/open state from a separately verified CRM
 // port. Never substitute environment flags or a cached positive decision.
 createActivationDb:(release:Release)=>ProductionActivationDb;
 // Caller must supply the independently verified, allowlisted SQL transports.
 // No production connection factory or credentials are provisioned here.
 createDbs:(release:Release)=>ExternalHttpDbs;
 createSellerWorkspaceDb?:()=>{query:(sql:string,values:readonly unknown[])=>Promise<{rows:readonly unknown[]}>};
 trustedClientKey:(r:Request)=>Promise<string|null>;
};
export function makeProductionExternalServer(deps:Deps){
 let gate:{identity:string;db:ProductionActivationDb;check:()=>Promise<boolean>}|undefined;
 let cached:{identity:string;handler:(r:Request)=>Promise<Response>}|undefined;
 let sellerCached:typeof cached;
 const diagnostics=createAccountStatusAvailabilityDiagnostic();
 const boundary=makeProductionBoundary({
  env:deps.env,
  async readActivation(release:Release,request?:Request){
   if(!PILOT_LEGAL_STORAGE_APPROVED||!readPilotLegalRelease(deps.env.BITO_CONNECT_PRODUCTION_LEGAL_DOCUMENTS))return false;
   const issuer='https://'+release.externalProjectRef+'.supabase.co/auth/v1';
   const seller=!!request&&isSellerWorkspacePath(new URL(request.url).pathname);
   const mode=readProductionRegistrationMode(deps.env,issuer);
   if(seller?!mode?.seller:!mode?.investor)return false;
   const identity=JSON.stringify(release);
   if(gate&&gate.identity!==identity)return false;
   if(!gate){
    const db=deps.createActivationDb(release);
    gate={identity,db,check:maakProductionActivationCheck(db,release.externalProjectRef)};
   }
   return gate.check();
  },
  async handle(request:Request,release:Release){
   // Existing pilot policy remains authoritative; mandate links remain closed.
   // Seller workspace is independently enabled and has its own scoped port.
   if(new URL(request.url).pathname==='/api/verkoper/mandaat')return new Response(JSON.stringify({ok:false}),{status:404,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'}});
   const identity=JSON.stringify(release);
   const seller=isSellerWorkspacePath(new URL(request.url).pathname);
   if(seller&&(deps.env.BITO_CONNECT_PRODUCTION_SELLER_WORKSPACE_ENABLED!=='true'||!deps.createSellerWorkspaceDb))throw Error('Seller workspace not configured');
   const existing=seller?sellerCached:cached;
   if(existing&&existing.identity!==identity)throw Error('Production identity changed; restart required');
   if(!existing){
    const dbs=deps.createDbs(release);assertExternalHttpPorts(dbs);
    if(!gate||gate.identity!==identity||Object.values(dbs).some(db=>db===gate?.db))throw Error('Missing isolated activation connection');
    const issuer='https://'+release.externalProjectRef+'.supabase.co/auth/v1';
    const mode=readProductionRegistrationMode(deps.env,issuer);
    if(!mode||(seller?!mode.seller:!mode.investor))throw Error('Missing production registration mode');
    const scopedDbs=mode.kind==='regular'?dbs:scopePilotPublication(dbs,()=>readProductionPilotPolicy(deps.env,issuer));
    const documents=readPilotLegalRelease(deps.env.BITO_CONNECT_PRODUCTION_LEGAL_DOCUMENTS);
    if(!documents)throw Error('Missing reviewed legal documents');
    const handler=maakCompleteFreshExternalComposition({
     crmOrigin:release.crmOrigin,crmProjectRef:release.crmProjectRef,
     portalOrigin:release.portalOrigin,externalProjectRef:release.externalProjectRef,
     externalPublishableKey:deps.env.BITO_CONNECT_PRODUCTION_EXTERNAL_PUBLISHABLE_KEY??'',
     externalSecret:deps.env.BITO_CONNECT_PRODUCTION_EXTERNAL_SECRET??''
    },scopedDbs,deps.trustedClientKey,verified=>{
      const current=readProductionRegistrationMode(deps.env,issuer);
      return current?.kind===mode.kind&&current.investor?.allows(verified)===true;
     },documents,'production-candidate',seller?{db:deps.createSellerWorkspaceDb!(),legalDocuments:documents,authorizeIdentity:verified=>{
      const current=readProductionRegistrationMode(deps.env,issuer);
      return current?.kind===mode.kind&&current.seller?.allows(verified)===true;
     }}:undefined);
    if(seller)sellerCached={identity,handler};else cached={identity,handler};
   }
   diagnostics.markApplicationReached(request);
   return (seller?sellerCached!:cached!).handler(request);
  }
 });
 return (request:Request)=>diagnostics.observe(request,boundary);
}

/** Closed, source-approved entry for the future production host. No provider
 * calls or clients are created by construction; runtime approval remains null. */
export function makeProductionExternalEntry(env:Deps['env'],trustedClientKey:Deps['trustedClientKey']){
 const factories=createProductionDbFactories(env);
 return makeProductionExternalServer({env,trustedClientKey,createActivationDb:factories.createActivationDb,createDbs:factories.createDbs,createSellerWorkspaceDb:()=>createSellerProductionDb('seller',env)});
}
