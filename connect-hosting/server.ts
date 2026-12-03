// Separate Vercel project root only. No imports from the production API.
import {makeHostedPreviewFetch} from '../portal-server/hosted-preview.mjs';
import {freshStagingPortInventory,createFreshHttpDbs} from '../portal-server/fresh-staging-db.mjs';
import {maakCompleteFreshStagingComposition} from '../src/lib/portal/server/connectStagingComposition';

import {maakSupabaseIdentityVerifier,maakLiveSessionCheck} from '../src/lib/portal/server/identityVerifier';
import {maakStagingApplicantLookup} from '../src/lib/portal/server/applicantDirectory';
function createAcceptanceVerifier(config:any,dbs:any,scope:{subject:string;chain?:boolean}){
 const issuer='https://'+config.external.projectRef+'.supabase.co/auth/v1';
 const verify=maakSupabaseIdentityVerifier({issuer,publishableKey:config.external.publishableKey,sessionActive:maakLiveSessionCheck(dbs.session,issuer)});
 const lookup=maakStagingApplicantLookup({enabled:true,internalIssuer:'https://'+config.crm.projectRef+'.supabase.co/auth/v1',externalIssuer:issuer,externalSecret:config.external.serverSecret});
 return async(token:string)=>{const identity=await verify(token);if(identity?.issuer!==issuer||identity.subject!==scope.subject||identity.emailVerified!==true)return false;if(!scope.chain)return true;const external=await lookup(issuer,scope.subject);return external?.issuer===issuer&&external.subject===scope.subject&&external.emailVerified===true&&external.email==='connect-investor-test@example.invalid';};
}
export const fetchConnectPreview=makeHostedPreviewFetch({
 env:process.env,inventory:freshStagingPortInventory(),
 createDbs:createFreshHttpDbs,compose:maakCompleteFreshStagingComposition,createAcceptanceVerifier
});

