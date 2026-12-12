// Server-only invite list. A production gate is necessary but never sufficient.
// This policy cannot activate the source approval, database gate or CRM access.
import type {VerifiedPortalIdentity} from '../accountToegang';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const issuer=/^https:\/\/[a-z0-9]{20}\.supabase\.co\/auth\/v1$/;
const iso=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const maxDuration=14*24*60*60*1000;
type Env=Record<string,string|undefined>;
export function readProductionPilotPolicy(env:Env,externalIssuer:string,now=Date.now()){
 if(typeof window!=='undefined'||env.BITO_CONNECT_PRODUCTION_PILOT_ENABLED!=='true'||!issuer.test(externalIssuer)||!Number.isFinite(now))return null;
 const end=env.BITO_CONNECT_PRODUCTION_PILOT_EXPIRES_AT??'',start=env.BITO_CONNECT_PRODUCTION_PILOT_STARTS_AT??'';
 if(!iso.test(start)||!iso.test(end))return null;
 const starts=Date.parse(start),expires=Date.parse(end);
 if(!Number.isFinite(starts)||!Number.isFinite(expires)||new Date(starts).toISOString()!==start||new Date(expires).toISOString()!==end||starts>now||expires<=now||expires-starts>maxDuration)return null;
 let values:unknown;try{values=JSON.parse(env.BITO_CONNECT_PRODUCTION_PILOT_SUBJECTS??'');}catch{return null;}
 if(!Array.isArray(values)||values.length<1||values.length>3||values.some(v=>typeof v!=='string'||!uuid.test(v))||new Set(values).size!==values.length)return null;
 const publicationId=env.BITO_CONNECT_PRODUCTION_PILOT_PUBLICATION_ID??'';
 const revisionText=env.BITO_CONNECT_PRODUCTION_PILOT_PUBLICATION_REVISION??'';
 if(!uuid.test(publicationId)||!(/^[1-9][0-9]{0,9}$/).test(revisionText)||Number(revisionText)>2147483647)return null;
 const revision=Number(revisionText);
 const invited=new Set<string>(values);
 const current=(at:number)=>Number.isFinite(at)&&at>=starts&&at<expires;
 return Object.freeze({allowsPublicationId(id:unknown,at=Date.now()){
  return current(at)&&id===publicationId;
 },allowsPublication(id:unknown,rev:unknown,at=Date.now()){
  return current(at)&&id===publicationId&&rev===revision;
 },allows(identity:VerifiedPortalIdentity,at=Date.now()){
  return current(at)&&identity.issuer===externalIssuer&&identity.emailVerified===true&&invited.has(identity.subject);
 }});
}
