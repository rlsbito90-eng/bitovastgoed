// Regular production registration is an explicit mode, never a fallback
// from an invalid or expired pilot. This checks only verified identity;
// CRM status, legal evidence, publication permissions and mandate remain
// independently required in the existing SQL and HTTP domain transports.
import type {VerifiedPortalIdentity} from '../accountToegang';
import {readProductionPilotPolicy} from './productionPilotPolicy';
import {readProductionSellerPolicy} from './productionSellerPolicy';
type Env=Record<string,string|undefined>;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const issuerPattern=/^https:\/\/[a-z0-9]{20}\.supabase\.co\/auth\/v1$/;
export function readProductionRegistrationMode(env:Env,issuer:string){
 if(typeof window!=='undefined'||!issuerPattern.test(issuer))return null;
 const mode=env.BITO_CONNECT_PRODUCTION_REGISTRATION_MODE;
 if(mode!==undefined&&mode!=='regular'&&mode!=='restricted')return null;
 if(mode==='regular'){
  // A regular release must deliberately retire pilot manifests.
  if(Object.keys(env).some(k=>k.startsWith('BITO_CONNECT_PRODUCTION_PILOT_')&&env[k]!==undefined)||env.BITO_CONNECT_PRODUCTION_SELLER_SUBJECTS!==undefined)return null;
  const allows=(identity:VerifiedPortalIdentity)=>identity.issuer===issuer&&identity.emailVerified===true&&uuid.test(identity.subject);
  return {kind:'regular' as const,investor:{allows},seller:env.BITO_CONNECT_PRODUCTION_SELLER_WORKSPACE_ENABLED==='true'?{allows}:null};
 }
 const investor=readProductionPilotPolicy(env,issuer),seller=readProductionSellerPolicy(env,issuer);
 return investor||seller?{kind:'restricted' as const,investor,seller}:null;
}
