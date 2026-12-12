import {z} from 'zod';
import {roleDraftCommand,validateRoleDraftResult,type RoleDraftCommand} from '../brokerageRoleDraftContract';
import type {FreshAdminDb} from './freshAdminPorts';
import {assertSyntheticProofReviewOrigin} from './pilotRegistrationProofReview';

export const ROLE_DRAFT_REVIEW_SQL=Object.freeze({
 read:'select bito_portal_private.role_transport_session_read($1::uuid,$2::uuid,$3::uuid) as result',
 append:'select bito_portal_private.role_transport_session_append($1::uuid,$2::uuid,$3::uuid,$4::integer,$5::text,$6::uuid,$7::text) as result'
});
export type RoleDraftReviewPorts={readDb:FreshAdminDb;writeDb?:FreshAdminDb};
/** Review-only: exact restricted transport facade; no credential discovery, public API, or production port. */
export function maakRoleDraftReviewPort(deps:RoleDraftReviewPorts&{origin:string}){
 assertSyntheticProofReviewOrigin(deps.origin);
 if(typeof window!=='undefined'||typeof deps.readDb?.query!=='function'||deps.readDb===deps.writeDb||(deps.writeDb!==undefined&&typeof deps.writeDb.query!=='function'))throw Error('Missing isolated role draft review ports');
 async function call(db:FreshAdminDb,statement:string,values:readonly (string|number|null)[]){
  const {rows}=await db.query(statement,values);
  if(rows.length!==1||!rows[0]||typeof rows[0]!=='object'||Object.keys(rows[0]).length!==1||!('result' in rows[0]))throw Error('Invalid role draft response');
  return rows[0].result;
 }
 return async(actor:string,sessionId:string,command:RoleDraftCommand)=>{
  const a=z.string().uuid().parse(actor),s=z.string().uuid().parse(sessionId),c=roleDraftCommand.parse(command);
  const read={actie:'lezen' as const,objectId:c.objectId};
  const readLatest=async()=>validateRoleDraftResult(read,await call(deps.readDb,ROLE_DRAFT_REVIEW_SQL.read,[a,s,c.objectId]));
  if(c.actie==='lezen')return readLatest();
  if(!deps.writeDb)throw Object.assign(Error('Role draft is read-only'),{code:'42501'});
  const acknowledged=validateRoleDraftResult(c,await call(deps.writeDb,ROLE_DRAFT_REVIEW_SQL.append,[a,s,c.objectId,c.expectedRevision,c.proposedSide,c.sellerId,c.changeReason]));
  // The writer's response alone is not evidence that the transaction committed.
  // Read through the separate reader and do not replay uncertain mutations.
  const verified=validateRoleDraftResult(c,await readLatest());
  if(verified.revision!==acknowledged.revision)throw Error('Role draft not independently confirmed');
  return verified;
 };
}
