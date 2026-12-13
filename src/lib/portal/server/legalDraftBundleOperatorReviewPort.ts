// Exact disposable SQL facade only. Not a production database adapter.
import {z} from 'zod';
import {operatorCommand,validateOperatorResult,type OperatorCommand} from '../legalDraftBundleOperatorProfile';
import type {FreshAdminDb} from './freshAdminPorts';
import {assertSyntheticProofReviewOrigin,assertProductionProofTarget} from './pilotRegistrationProofReview';
import {OPERATOR_PROFILE_SQL} from '../../../../portal-server/production-operator-profile-queries.mjs';
export const OPERATOR_REVIEW_SQL={
 read:'select bito_portal_private.review_operator_profile_read($1::uuid,$2::uuid) as result',
 append:'select bito_portal_private.review_operator_profile_append($1::uuid,$2::uuid,$3::integer,$4::text::jsonb,$5::boolean) as result'
} as const;
export type OperatorReviewPorts={readDb:FreshAdminDb;writeDb?:FreshAdminDb};
export function maakOperatorProfileReviewPort(deps:OperatorReviewPorts&{origin:string}){
 assertSyntheticProofReviewOrigin(deps.origin);
 if(deps.readDb===deps.writeDb)throw Error('Missing isolated operator review ports');
 return makePort(deps,OPERATOR_REVIEW_SQL);
}
// Deliberate use of the already deployed legal credential: both commands are
// separately committed and re-read, not independent database identities.
// This candidate is not itself a release gate or an external route.
export function maakOperatorProfileProductionCandidatePort(deps:{db:FreshAdminDb;crmOrigin:string;portalOrigin:string;crmProjectRef:string;externalProjectRef:string}){
 assertProductionProofTarget(deps);
 return makePort({readDb:deps.db,writeDb:deps.db},OPERATOR_PROFILE_SQL);
}
function makePort(deps:OperatorReviewPorts,sql:{read:string;append:string}){
 if(typeof window!=='undefined'||typeof deps.readDb?.query!=='function'||(deps.writeDb!==undefined&&typeof deps.writeDb.query!=='function'))throw Error('Missing operator profile ports');
 async function call(db:FreshAdminDb,sql:string,values:readonly (string|number|boolean)[]){
  const {rows}=await db.query(sql,values);
  if(rows.length!==1||!rows[0]||typeof rows[0]!=='object'||Object.keys(rows[0]).length!==1||!('result' in rows[0]))throw Error('Invalid profile response');
  return rows[0].result;
 }
 return async(actor:string,sessionId:string,raw:OperatorCommand)=>{
  const a=z.string().uuid().parse(actor),s=z.string().uuid().parse(sessionId),c=operatorCommand.parse(raw);
  const read=async()=>validateOperatorResult({actie:'lezen'},await call(deps.readDb,sql.read,[a,s]));
  if(c.actie==='lezen')return read();
  if(!deps.writeDb)throw Object.assign(Error('Profile is read-only'),{code:'42501'});
  const acknowledged=validateOperatorResult(c,await call(deps.writeDb,sql.append,[a,s,c.expectedRevision,JSON.stringify(c.fields),c.bevestigd]));
  const verified=validateOperatorResult(c,await read());
  if(JSON.stringify(acknowledged)!==JSON.stringify(verified))throw Error('Profile not independently confirmed');
  return verified;
 };
}
