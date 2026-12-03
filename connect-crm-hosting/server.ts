import {makeHostedCrmFetch} from '../portal-server/hosted-preview.mjs';
import {freshStagingPortInventory,createFreshHttpDbs} from '../portal-server/fresh-staging-db.mjs';
import {maakCompleteFreshStagingComposition} from '../src/lib/portal/server/connectStagingComposition';
import {maakSupabaseIdentityVerifier,maakCrmLiveSessionCheck} from '../src/lib/portal/server/identityVerifier';
import {maakStagingApplicantLookup} from '../src/lib/portal/server/applicantDirectory';
function createAcceptanceVerifier(config:any,dbs:any,scope:{subject:string;externalSubject:string}){
 const internalIssuer='https://'+config.crm.projectRef+'.supabase.co/auth/v1',externalIssuer='https://'+config.external.projectRef+'.supabase.co/auth/v1';
 const verify=maakSupabaseIdentityVerifier({issuer:internalIssuer,publishableKey:config.crm.publishableKey,sessionActive:maakCrmLiveSessionCheck(dbs.account,internalIssuer)});
 const lookup=maakStagingApplicantLookup({enabled:true,internalIssuer,externalIssuer,externalSecret:config.external.serverSecret});
 return async(token:string)=>{
  const identity=await verify(token);
  if(identity?.subject!==scope.subject||identity.issuer!==internalIssuer||!identity.emailVerified)return false;
  const external=await lookup(externalIssuer,scope.externalSubject);
  return external?.subject===scope.externalSubject&&external.issuer===externalIssuer&&external.emailVerified===true;
 };
}
export const fetchCrmPreview=makeHostedCrmFetch({env:process.env,inventory:freshStagingPortInventory(),createDbs:createFreshHttpDbs,compose:maakCompleteFreshStagingComposition,createAcceptanceVerifier});
