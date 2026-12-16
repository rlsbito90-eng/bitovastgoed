// Seller identity authorization is independent of the investor invitation
// and publication scope. Default closed; only an explicit approved set of
// verified seller subjects is allowed. No domain access without SQL checks.
// A broader registration release requires separately reviewed legal evidence.
import type {VerifiedPortalIdentity} from '../accountToegang';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const issuer=/^https:\/\/[a-z0-9]{20}\.supabase\.co\/auth\/v1$/;
type Env=Record<string,string|undefined>;
export function readProductionSellerPolicy(env:Env,externalIssuer:string){
 if(typeof window!=='undefined'||env.BITO_CONNECT_PRODUCTION_SELLER_WORKSPACE_ENABLED!=='true'||!issuer.test(externalIssuer))return null;
 let values:unknown;try{values=JSON.parse(env.BITO_CONNECT_PRODUCTION_SELLER_SUBJECTS??'');}catch{return null;}
 if(!Array.isArray(values)||values.length<1||values.length>100||values.some(v=>typeof v!=='string'||!uuid.test(v))||new Set(values).size!==values.length)return null;
 const subjects=new Set<string>(values);
 return Object.freeze({allows(identity:VerifiedPortalIdentity){
  return identity.issuer===externalIssuer&&identity.emailVerified===true&&subjects.has(identity.subject);
 }});
}
