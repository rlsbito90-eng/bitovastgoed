// Separate Vercel project root only. No imports from the production API.
import {makeHostedPreviewFetch} from '../portal-server/hosted-preview.mjs';
import {freshStagingPortInventory,createFreshHttpDbs} from '../portal-server/fresh-staging-db.mjs';
import {maakCompleteFreshStagingComposition} from '../src/lib/portal/server/connectStagingComposition';

import {maakSupabaseIdentityVerifier,maakLiveSessionCheck} from '../src/lib/portal/server/identityVerifier';
function createAcceptanceVerifier(config:any,dbs:any,scope:{subject:string}){
 const issuer='https://'+config.external.projectRef+'.supabase.co/auth/v1';
 const verify=maakSupabaseIdentityVerifier({issuer,publishableKey:config.external.publishableKey,sessionActive:maakLiveSessionCheck(dbs.session,issuer)});
 return async(token:string)=>{const identity=await verify(token);return identity?.issuer===issuer&&identity.subject===scope.subject&&identity.emailVerified===true;};
}
export const fetchConnectPreview=makeHostedPreviewFetch({
 env:process.env,inventory:freshStagingPortInventory(),
 createDbs:createFreshHttpDbs,compose:maakCompleteFreshStagingComposition,createAcceptanceVerifier
});

