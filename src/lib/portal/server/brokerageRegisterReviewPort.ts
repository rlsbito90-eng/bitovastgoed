import {z} from 'zod';
import {brokerageCommand,validateBrokerageResult,type BrokerageCommand} from '../brokerageRegisterContract';
import type {FreshAdminDb} from './freshAdminPorts';
export const BROKERAGE_REVIEW_SQL={
 linked:'select bito_portal_private.review_brokerage_linked($1::uuid,$2::text,$3::uuid,$4::uuid,$5::uuid) as result',
 list:'select bito_portal_private.review_brokerage_list($1::uuid,$2::uuid,$3::uuid) as result',
 history:'select bito_portal_private.review_brokerage_history($1::uuid,$2::uuid,$3::uuid,$4::integer) as result',
 append:'select bito_portal_private.review_brokerage_append($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::text,$6::integer,$7::text::jsonb) as result'
} as const;
/** Test-only SQL adapter. Future trusted host must supply actor from verified
 * CRM session, not a browser body. Existing production compositions untouched. */
export function maakBrokerageReviewPort(deps:{reviewOrigin:string;readDb:FreshAdminDb;writeDb:FreshAdminDb}){
 const u=new URL(deps.reviewOrigin);
 if(typeof window!=='undefined'||u.origin!==deps.reviewOrigin||u.protocol!=='https:'||!u.hostname.endsWith('.invalid')||deps.readDb===deps.writeDb||typeof deps.readDb?.query!=='function'||typeof deps.writeDb?.query!=='function')throw Error('Missing isolated brokerage review ports');
 return async(actor:string,command:BrokerageCommand)=>{
  const a=z.string().uuid().parse(actor),c=brokerageCommand.parse(command);
  const payload=c.actie==='registreren'?JSON.stringify(c.payload):null;
  if(payload&&new TextEncoder().encode(payload).length>65536)throw Error('Ongeldige opdracht');
  const response=c.actie==='gekoppeld'?await deps.readDb.query(BROKERAGE_REVIEW_SQL.linked,[a,c.scope,c.targetId,c.objectId,c.after]):c.actie==='lezen'?await deps.readDb.query(BROKERAGE_REVIEW_SQL.list,[a,c.objectId,c.after]):c.actie==='historie'?await deps.readDb.query(BROKERAGE_REVIEW_SQL.history,[a,c.objectId,c.streamId,c.before]):await deps.writeDb.query(BROKERAGE_REVIEW_SQL.append,[a,c.objectId,c.streamId,c.payerId,c.side,c.expectedRevision,payload]);
  const rows=response.rows;
  if(rows.length!==1||!rows[0]||typeof rows[0]!=='object'||!('result' in rows[0]))throw Error('Ongeldige databasebevestiging');
  const raw=rows[0].result;
  if(c.actie==='registreren'){
   const v=z.object({streamId:z.string().uuid(),revision:z.number().int().positive()}).strict().parse(raw);
   return validateBrokerageResult(c,{actie:c.actie,objectId:c.objectId,...v});
  }
  if(c.actie==='gekoppeld')return validateBrokerageResult(c,{actie:c.actie,objectId:c.objectId,scope:c.scope,targetId:c.targetId,items:raw});
  return validateBrokerageResult(c,{actie:c.actie,objectId:c.objectId,...(c.actie==='historie'?{streamId:c.streamId}:{}),items:raw});
 };
}
