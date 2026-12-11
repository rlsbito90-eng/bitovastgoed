// Review-only scoped reference listing; no production composition or grants.
import type {VerifiedPortalIdentity} from '../accountToegang';
import type {InboxIdentity} from './accountInboxService';
import type {FreshHistoryDb} from './freshHistoryPorts';
import {normalizedEmail} from './crmPartyMatch';
import {registrationProofRefs} from '../../../../portal/pilotRegistrationProofRefs';
export const OWN_PILOT_REFS_SQL='select bito_portal_private.runtime_pilot_own_registration_refs($1::text,$2::text,$3::text,$4::uuid) as result';
export const CRM_PILOT_REFS_SQL='select bito_portal_private.runtime_pilot_relation_registration_refs($1::uuid,$2::uuid,$3::uuid) as result';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const issuer=/^https:\/\/[a-z0-9]{20}\.supabase\.co\/auth\/v1$/;
const deny=()=>Object.assign(Error('registration_proof_not_available'),{code:'42501'});
async function read(db:FreshHistoryDb,sql:string,params:readonly string[],registration:string){
 const {rows}=await db.query(sql,params);
 if(rows.length!==1||!rows[0]||typeof rows[0]!=='object'||!('result' in rows[0]))throw deny();
 const refs=registrationProofRefs.parse(rows[0].result);
 if(refs.some(r=>r.ndaBewijs!==registration))throw deny();
 return refs;
}
export function maakOwnPilotRefsPort(deps:{externalIssuer:string;receiptDb:FreshHistoryDb;lookup:(issuer:string,subject:string)=>Promise<InboxIdentity|null>}){
 if(typeof window!=='undefined'||!issuer.test(deps.externalIssuer)||typeof deps.receiptDb?.query!=='function'||typeof deps.lookup!=='function')throw Error('Missing external reference dependencies');
 return async(identity:VerifiedPortalIdentity,registration:string)=>{
  if(identity.issuer!==deps.externalIssuer||identity.emailVerified!==true||!uuid.test(identity.subject)||!uuid.test(registration))throw deny();
  const i=await deps.lookup(identity.issuer,identity.subject);
  const email=i?.issuer===identity.issuer&&i.subject===identity.subject&&i.emailVerified===true?normalizedEmail(i.email):null;
  if(!email)throw deny();
  return read(deps.receiptDb,OWN_PILOT_REFS_SQL,[identity.issuer,identity.subject,email,registration],registration);
 };
}
export function maakInternalPilotRefsPort(deps:{historyDb:FreshHistoryDb}){
 if(typeof window!=='undefined'||typeof deps.historyDb?.query!=='function')throw Error('Missing internal reference dependencies');
 return async(actor:string,relation:string,registration:string)=>{
  if(!uuid.test(actor)||!uuid.test(relation)||!uuid.test(registration))throw deny();
  return read(deps.historyDb,CRM_PILOT_REFS_SQL,[actor,relation,registration],registration);
 };
}
export function maakPilotRefsPorts(deps:{externalIssuer:string;receiptDb:FreshHistoryDb;historyDb:FreshHistoryDb;lookup:(issuer:string,subject:string)=>Promise<InboxIdentity|null>}){
 if(deps.receiptDb===deps.historyDb)throw Error('Separate internal and external proof transports required');
 return {own:maakOwnPilotRefsPort(deps),internal:maakInternalPilotRefsPort(deps)};
}
