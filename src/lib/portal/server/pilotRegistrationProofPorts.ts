// Review-only transport boundary. No route or production grants installed.
// SQL functions must independently enforce scope and return historical snapshots.
import type {VerifiedPortalIdentity} from '../accountToegang';
import type {InboxIdentity} from './accountInboxService';
import type {FreshHistoryDb} from './freshHistoryPorts';
import {normalizedEmail} from './crmPartyMatch';
import {checkPilotRegistrationProof,renderPilotRegistrationProof} from './pilotRegistrationProofPdf';
import {agreementPdfResponse} from './agreementPdf';
export const OWN_PILOT_PROOF_SQL='select bito_portal_private.runtime_pilot_own_registration_proof($1::text,$2::text,$3::text,$4::uuid) as result';
export const CRM_PILOT_PROOF_SQL='select bito_portal_private.runtime_pilot_relation_registration_proof($1::uuid,$2::uuid,$3::uuid) as result';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const issuer=/^https:\/\/[a-z0-9]{20}\.supabase\.co\/auth\/v1$/;
const deny=()=>Object.assign(Error('registration_proof_not_available'),{code:'42501'});
async function readProof(db:FreshHistoryDb,sql:string,params:readonly string[],proof:string){
 const {rows}=await db.query(sql,params);
 if(rows.length!==1||!rows[0]||typeof rows[0]!=='object'||!('result' in rows[0]))throw deny();
 const value=rows[0].result;
 if(!value||typeof value!=='object'||Object.keys(value).length!==2||!('proof' in value)||!('documents' in value))throw deny();
 const checked=checkPilotRegistrationProof(value.proof,value.documents);
 if(checked.legal.bewijs!==proof)throw deny();
 return agreementPdfResponse(await renderPilotRegistrationProof(value.proof,value.documents),'registratiebewijs-'+proof+'.pdf');
}
export function maakOwnPilotProofPort(deps:{externalIssuer:string;receiptDb:FreshHistoryDb;lookup:(issuer:string,subject:string)=>Promise<InboxIdentity|null>}){
 if(typeof window!=='undefined'||!issuer.test(deps.externalIssuer)||typeof deps.receiptDb?.query!=='function'||typeof deps.lookup!=='function')throw Error('Missing external proof dependencies');
 return async(identity:VerifiedPortalIdentity,proof:string)=>{
  // The caller must verify a live session and pilot scope before invoking.
  if(identity.issuer!==deps.externalIssuer||identity.emailVerified!==true||!uuid.test(identity.subject)||!uuid.test(proof))throw deny();
  const i=await deps.lookup(identity.issuer,identity.subject);
  const email=i?.issuer===identity.issuer&&i.subject===identity.subject&&i.emailVerified===true?normalizedEmail(i.email):null;
  if(!email)throw deny();
  return readProof(deps.receiptDb,OWN_PILOT_PROOF_SQL,[identity.issuer,identity.subject,email,proof],proof);
 };
}
export function maakInternalPilotProofPort(deps:{historyDb:FreshHistoryDb}){
 if(typeof window!=='undefined'||typeof deps.historyDb?.query!=='function')throw Error('Missing internal proof dependencies');
 return async(actor:string,relation:string,proof:string)=>{
  // actor must come from verified internal session, never request JSON.
  if(!uuid.test(actor)||!uuid.test(relation)||!uuid.test(proof))throw deny();
  return readProof(deps.historyDb,CRM_PILOT_PROOF_SQL,[actor,relation,proof],proof);
 };
}
export function maakPilotProofPorts(deps:{externalIssuer:string;receiptDb:FreshHistoryDb;historyDb:FreshHistoryDb;lookup:(issuer:string,subject:string)=>Promise<InboxIdentity|null>}){
 if(deps.receiptDb===deps.historyDb)throw Error('Separate internal and external proof transports required');
 return {own:maakOwnPilotProofPort(deps),internal:maakInternalPilotProofPort(deps)};
}
