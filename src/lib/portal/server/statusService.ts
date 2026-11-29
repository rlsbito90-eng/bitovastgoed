import type { RegistrationQuery } from './accountStatusDb';
import { maakSupabaseIdentityVerifier } from './identityVerifier';
import { maakStatusHttpCore } from './statusHttpCore';
import type { PortalIdentityConfig, VerifiedPortalIdentity } from '../accountToegang';

/** Production composition: no synthetic verifier, no default credentials. */
export function maakStatusService(deps:{
 config:PortalIdentityConfig;
 portalOrigin:string;
 publishableKey:string;
 db:RegistrationQuery;
 allowRequest:(request:Request)=>Promise<boolean>;
}){
 let config={...deps.config};
 let verifieerPortalToken:(token:string)=>Promise<VerifiedPortalIdentity|null>=async()=>null;
 if(config.enabled){
  try{verifieerPortalToken=maakSupabaseIdentityVerifier({issuer:config.portalIssuer,publishableKey:deps.publishableKey});}
  catch{config={...config,enabled:false};}
 }
 return maakStatusHttpCore({...deps,config,verifieerPortalToken});
}
