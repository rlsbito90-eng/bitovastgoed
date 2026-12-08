// Production CRM entry, separate from the synthetic rehearsal and external portal.
import {createClient} from '@supabase/supabase-js';
import {maakCompleteFreshInternalComposition,type InternalHttpDbs} from '../src/lib/portal/server/connectInternalComposition';
import {APPROVED_INTERNAL_TARGET,validateInternalRelease,createInternalProductionDbFactories} from '../portal-server/production-internal-db.mjs';
import {APPROVED_PRODUCTION_IDENTITY} from '../portal-server/production-boundary.mjs';
import {makeInternalIngressKey} from '../portal-server/internal-ingress.mjs';

type Env=Record<string,string|undefined>;
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const unavailable=()=>new Response(JSON.stringify({ok:false}),{status:503,headers});
// Requires an independently reviewed hosted spoofing proof, never an env flag.
const APPROVED_INTERNAL_EDGE=false;
export function makeProductionCrmEntry(env:Env){
 let handle:((r:Request)=>Promise<Response>)|undefined;
 let releaseIdentity:string|undefined;
 return async(r:Request)=>{
  try{
   const release=validateInternalRelease(env,APPROVED_INTERNAL_TARGET);
   if(!APPROVED_INTERNAL_EDGE)return unavailable();
   const current=JSON.stringify(release);
   if(releaseIdentity&&releaseIdentity!==current)return unavailable();
   if(!handle){
    const crmKey=env.BITO_CONNECT_INTERNAL_CRM_PUBLISHABLE_KEY??'';
    const directorySecret=env.BITO_CONNECT_INTERNAL_DIRECTORY_SECRET??'';
    const ingressSecret=env.BITO_CONNECT_INTERNAL_INGRESS_SECRET??'';
    if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(crmKey)||!/^sb_secret_[A-Za-z0-9_-]+$/.test(directorySecret)||!/^[a-f0-9]{64}$/.test(ingressSecret)||env.BITO_CONNECT_PRODUCTION_EXTERNAL_SECRET!==undefined||env.BITO_CONNECT_PRODUCTION_PORT_PASSWORDS!==undefined||env.BITO_CONNECT_PORT_PASSWORDS!==undefined)return unavailable();
    const directory=createClient('https://'+release.externalProjectRef+'.supabase.co',directorySecret,{
     auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
     global:{fetch:(input,init)=>fetch(input,{...init,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)})}
    });
    const factories=createInternalProductionDbFactories(env);
    handle=maakCompleteFreshInternalComposition({enabled:true,crmOrigin:release.crmOrigin,sellerOrigin:APPROVED_PRODUCTION_IDENTITY.portalOrigin,crmProjectRef:release.crmProjectRef,externalProjectRef:release.externalProjectRef,crmPublishableKey:crmKey},{
     createDbs:()=>factories.createDbs() as InternalHttpDbs,
     lookupApplicant:async subject=>{const {data,error}=await directory.auth.admin.getUserById(subject);return error?null:data?.user??null;},
     trustedClientKey:makeInternalIngressKey({origin:release.crmOrigin,secret:ingressSecret,edgeVerified:APPROVED_INTERNAL_EDGE})
    });
    releaseIdentity=current;
   }
   return await handle(r);
  }catch{return unavailable();}
 };
}
export const fetchCrmProduction=makeProductionCrmEntry(process.env);
