import {z} from 'zod';
import {brokerageCommand,validateBrokerageResult,revisionPayload,type BrokerageCommand,type BrokeragePayload} from '../brokerageRegisterContract';
import type {FreshAdminDb} from './freshAdminPorts';
import {BROKERAGE_SQL,assertBrokerageProductionQuery} from '../../../../portal-server/production-brokerage-queries.mjs';
import {assertProductionProofTarget} from './pilotRegistrationProofReview';
export const BROKERAGE_REVIEW_SQL=BROKERAGE_SQL;
type Ports={readDb:FreshAdminDb;writeDb?:FreshAdminDb};
function assertPorts(deps:Ports,production:boolean){
 if(typeof window!=='undefined'||deps.readDb===deps.writeDb||typeof deps.readDb?.query!=='function'||(deps.writeDb===undefined?!production:typeof deps.writeDb.query!=='function'))throw Error('Missing isolated brokerage ports');
}
/** Synthetic adapter remains isolated; production candidate has separate exact
 * target and stricter draft/proposal-only command allowlist. */
export function maakBrokerageReviewPort(deps:Ports&{writeDb:FreshAdminDb}&{reviewOrigin:string}){
 const u=new URL(deps.reviewOrigin);
 if(u.origin!==deps.reviewOrigin||u.protocol!=='https:'||!u.hostname.endsWith('.invalid'))throw Error('Missing isolated brokerage review ports');
 return makePort(deps,false);
}
export function maakBrokerageProductionCandidatePort(deps:Ports&{crmOrigin:string;portalOrigin:string;crmProjectRef:string;externalProjectRef:string}){
 assertProductionProofTarget(deps);
 return makePort(deps,true);
}
function makePort(deps:Ports,production:boolean){
 assertPorts(deps,production);
 return async(actor:string,command:BrokerageCommand)=>{
  const a=z.string().uuid().parse(actor),c=brokerageCommand.parse(command);
  if(c.actie==='registreren'&&!deps.writeDb)throw Object.assign(Error('Commercial register is read-only'),{code:'42501'});
  const payload=c.actie==='registreren'?JSON.stringify(c.payload):null;
  if(payload&&new TextEncoder().encode(payload).length>65536)throw Error('Ongeldige opdracht');
  const dispatch=(kind:'read'|'write',sql:string,values:readonly (string|number|null)[])=>{
   if(production)assertBrokerageProductionQuery(kind,sql,values);
   const db=kind==='read'?deps.readDb:deps.writeDb;
   if(!db)throw Object.assign(Error('Commercial register is read-only'),{code:'42501'});
   return db.query(sql,values);
  };
  const response=c.actie==='gekoppeld'?await dispatch('read',BROKERAGE_REVIEW_SQL.linked,[a,c.scope,c.targetId,c.objectId,c.after]):c.actie==='lezen'?await dispatch('read',BROKERAGE_REVIEW_SQL.list,[a,c.objectId,c.after]):c.actie==='historie'?await dispatch('read',BROKERAGE_REVIEW_SQL.history,[a,c.objectId,c.streamId,c.before]):await dispatch('write',BROKERAGE_REVIEW_SQL.append,[a,c.objectId,c.streamId,c.payerId,c.side,c.expectedRevision,payload]);
  const rows=response.rows;
  if(rows.length!==1||!rows[0]||typeof rows[0]!=='object'||!('result' in rows[0]))throw Error('Ongeldige databasebevestiging');
  const raw=rows[0].result;
  if(c.actie==='registreren'){
   const v=z.object({streamId:z.string().uuid(),revision:z.number().int().positive()}).strict().parse(raw);
   const acknowledged=validateBrokerageResult(c,{actie:c.actie,objectId:c.objectId,...v});
   if(production){
    // Append has already returned from its committed transaction. Independently
    // read the exact stream through the reader role before reporting success.
    // Never replay the append: a missing/mismatched readback is uncertain.
    const historyCommand={actie:'historie' as const,objectId:c.objectId,streamId:v.streamId,before:null};
    const check=await dispatch('read',BROKERAGE_REVIEW_SQL.history,[a,c.objectId,v.streamId,null]);
    if(check.rows.length!==1||!check.rows[0]||typeof check.rows[0]!=='object'||!('result' in check.rows[0]))throw Error('Registratie niet onafhankelijk bevestigd');
    const history=validateBrokerageResult(historyCommand,{actie:'historie',objectId:c.objectId,streamId:v.streamId,items:check.rows[0].result});
    if(history.actie!=='historie')throw Error('Registratie niet onafhankelijk bevestigd');
    const saved=history.items.find(item=>item.revision===v.revision);
    const canonical=(p:BrokeragePayload)=>JSON.stringify({...p,partner_allocations:[...p.partner_allocations].sort((x,y)=>x.relationId.localeCompare(y.relationId))});
    if(!saved||saved.created_by!==a||canonical(revisionPayload(saved))!==canonical(c.payload))throw Error('Registratie niet onafhankelijk bevestigd');
   }
   return acknowledged;
  }
  if(c.actie==='gekoppeld')return validateBrokerageResult(c,{actie:c.actie,objectId:c.objectId,scope:c.scope,targetId:c.targetId,items:raw});
  return validateBrokerageResult(c,{actie:c.actie,objectId:c.objectId,...(c.actie==='historie'?{streamId:c.streamId}:{}),items:raw});
 };
}
