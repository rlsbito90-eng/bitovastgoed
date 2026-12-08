import type {VerifiedPortalIdentity} from '../accountToegang';
import type {InboxIdentity} from './accountInboxService';
import type {HistoryRequest} from '../agreementHistory';
import {normalizedEmail} from './crmPartyMatch';

export const FRESH_LIVE_SQL='select bito_portal_private.runtime_v1_live_access($1::text,$2::text,$3::text) as allowed';
export const FRESH_OWN_RECEIPTS_SQL='select bito_portal_private.runtime_v1_own_receipts($1::text,$2::text,$3::text,$4::uuid,$5::uuid) as result';
export const FRESH_RELATION_RECEIPTS_SQL='select bito_portal_private.runtime_relation_receipts($1::uuid,$2::uuid,$3::uuid,$4::uuid) as result';
export const FRESH_OBJECT_HISTORY_SQL='select bito_portal_private.runtime_agreement_history($1::uuid,$2::text::jsonb) as result';
export type FreshHistoryDb={query:(sql:string,values:readonly (string|null)[])=>Promise<{rows:readonly unknown[]}>};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validId=(x:string|null)=>x===null||uuid.test(x);
function result(rows:readonly unknown[],array:boolean){
 if(rows.length!==1||!rows[0]||typeof rows[0]!=='object'||!('result' in rows[0])||!rows[0].result||(array&&!Array.isArray(rows[0].result)))throw Error('Invalid history response');
 return rows[0].result;
}
/** Only the server invokes these ports, after authenticating the actor.
 * The database independently checks live external identity or CRM role.
 * Internal and external receipt credentials must never be shared. */
export function maakFreshInternalHistoryPorts(deps:{historyDb:FreshHistoryDb}){
 if(typeof window!=='undefined'||typeof deps.historyDb?.query!=='function')throw Error('Missing isolated history ports');
 return {
  async relation(actor:string,relation:string,cursor:string|null,proof:string|null=null){
   if(!uuid.test(actor)||!uuid.test(relation)||!validId(cursor)||!validId(proof))throw Error('Invalid receipt scope');
   return result((await deps.historyDb.query(FRESH_RELATION_RECEIPTS_SQL,[actor,relation,cursor,proof])).rows,true);
  },
  async object(actor:string,command:HistoryRequest){
   if(!uuid.test(actor)||!uuid.test(command.objectId))throw Error('Invalid history scope');
   const json=JSON.stringify(command);
   if(new TextEncoder().encode(json).length>4096)throw Error('Invalid history command');
   return result((await deps.historyDb.query(FRESH_OBJECT_HISTORY_SQL,[actor,json])).rows,false);
  }
 };
}

/** Compatibility assembly for staging, preserving isolation of both transports. */
export function maakFreshHistoryPorts(deps:{externalIssuer:string;receiptDb:FreshHistoryDb;historyDb:FreshHistoryDb;lookup:(issuer:string,subject:string)=>Promise<InboxIdentity|null>}){
 if(deps.receiptDb===deps.historyDb)throw Error('Missing isolated history ports');
 return {own:maakFreshOwnReceiptPort(deps),...maakFreshInternalHistoryPorts({historyDb:deps.historyDb})};
}

/** External-only receipt port; no internal history connection required. */
export function maakFreshOwnReceiptPort(deps:{externalIssuer:string;receiptDb:FreshHistoryDb;lookup:(issuer:string,subject:string)=>Promise<InboxIdentity|null>}){
 if(typeof window!=='undefined'||typeof deps.receiptDb?.query!=='function'||typeof deps.lookup!=='function')throw Error('Missing isolated receipt port');
 return async function own(identity:VerifiedPortalIdentity,cursor:string|null,proof:string|null=null){
   if(identity.issuer!==deps.externalIssuer||identity.emailVerified!==true||!identity.subject||identity.subject.length>255||!validId(cursor)||!validId(proof))throw Object.assign(Error('account_not_available'),{code:'42501'});
   const current=await deps.lookup(identity.issuer,identity.subject);
   const email=current?.issuer===identity.issuer&&current.subject===identity.subject&&current.emailVerified===true?normalizedEmail(current.email):null;
   if(!email)throw Object.assign(Error('account_not_available'),{code:'42501'});
   return result((await deps.receiptDb.query(FRESH_OWN_RECEIPTS_SQL,[identity.issuer,identity.subject,email,cursor,proof])).rows,true);
  };
}
