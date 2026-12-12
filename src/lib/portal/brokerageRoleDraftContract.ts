import {z} from 'zod';
const id=z.string().uuid();
const side=z.enum(['onbekend','koper','verkoper']);
const reason=z.string().min(1).max(1000).refine(v=>v===v.trim());
export const roleDraftCommand=z.discriminatedUnion('actie',[
 z.object({actie:z.literal('lezen'),objectId:id}).strict(),
 z.object({actie:z.literal('concept_registreren'),objectId:id,expectedRevision:z.number().int().min(0).max(2147483645),proposedSide:side,sellerId:id.nullable(),changeReason:reason}).strict()
]).refine(c=>c.actie==='lezen'||(c.proposedSide==='onbekend')===(c.sellerId===null));
export type RoleDraftCommand=z.infer<typeof roleDraftCommand>;
export const roleDraftResult=z.object({
 objectId:id,revision:z.number().int().min(0).max(2147483646),proposedSide:side,sellerId:id.nullable(),
 changeReason:reason.nullable(),status:z.enum(['niet_ingesteld','concept'])
}).strict().refine(r=>(r.proposedSide==='onbekend')===(r.sellerId===null)&&(r.revision===0?r.status==='niet_ingesteld'&&r.proposedSide==='onbekend'&&r.changeReason===null:r.status==='concept'&&r.changeReason!==null));
export type RoleDraftResult=z.infer<typeof roleDraftResult>;
export type RoleDraftClient=(command:RoleDraftCommand,signal?:AbortSignal)=>Promise<RoleDraftResult>;
export function validateRoleDraftResult(rawCommand:unknown,rawResult:unknown){
 const c=roleDraftCommand.parse(rawCommand),r=roleDraftResult.parse(rawResult);
 if(c.objectId!==r.objectId)throw Error('Onjuist objectdossier');
 if(c.actie==='concept_registreren'&&(r.revision!==c.expectedRevision+1||r.proposedSide!==c.proposedSide||r.sellerId!==c.sellerId||r.changeReason!==c.changeReason||r.status!=='concept'))throw Error('Rolconcept niet bevestigd');
 return r;
}
// No production client, API route, or grants in this increment.
