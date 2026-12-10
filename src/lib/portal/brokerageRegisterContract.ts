import {z} from 'zod';
const id=z.string().uuid();
const revision=z.number().int().min(1).max(2147483646);
const cents=z.number().int().min(1).max(100000000000000);
const bp=z.number().int().min(1).max(10000);
export const brokerageStatus=z.enum(['concept','voorgesteld','akkoord_gecontroleerd','ingetrokken']);
export const brokerageSide=z.enum(['koper','verkoper']);
const fields={
 status:brokerageStatus,basis_kind:z.enum(['vraagprijs','bod','overeengekomen_koopsom','vast_bedrag','maatwerk']),
 basis_cents:cents.nullable(),basis_description:z.string().trim().min(1).max(1000),rate_bp:bp.nullable(),fixed_cents:cents.nullable(),
 bito_share_bp:z.number().int().min(0).max(10000),
 partner_allocations:z.array(z.object({relationId:id,shareBp:bp}).strict()).max(20),
 bid_id:id.nullable(),deal_id:id.nullable(),exact_terms:z.string().trim().min(1).max(12000).nullable(),
 evidence_reference:z.string().trim().min(1).max(500).nullable(),change_reason:z.string().trim().min(1).max(1000)
};
export const brokeragePayload=z.object(fields).strict().refine(p=>{
 const fixed=p.basis_kind==='vast_bedrag';
 return (fixed?p.rate_bp===null&&p.basis_cents===null&&p.fixed_cents!==null:p.rate_bp!==null&&p.basis_cents!==null&&p.fixed_cents===null)
 &&(p.basis_kind!=='bod'||p.bid_id!==null)
 &&p.bito_share_bp+p.partner_allocations.reduce((n,r)=>n+r.shareBp,0)===10000
 &&new Set(p.partner_allocations.map(r=>r.relationId)).size===p.partner_allocations.length
 &&(p.status==='concept'?p.evidence_reference===null:true)
 &&(!['voorgesteld','akkoord_gecontroleerd'].includes(p.status)||p.exact_terms!==null)
 &&(p.status!=='akkoord_gecontroleerd'||(p.evidence_reference!==null&&p.basis_kind!=='vraagprijs'));
},{message:'Controleer grondslag, verdeling en exacte voorwaarden.'});
export type BrokeragePayload=z.infer<typeof brokeragePayload>;
export const brokerageLinkedScope=z.enum(['deal','bod','relatie']);
export const brokerageLinkedCommand=z.object({actie:z.literal('gekoppeld'),objectId:id.nullable(),scope:brokerageLinkedScope,targetId:id,after:id.nullable()}).strict();
export const brokerageCommand=z.discriminatedUnion('actie',[
 brokerageLinkedCommand,
 z.object({actie:z.literal('lezen'),objectId:id,after:id.nullable()}).strict(),
 z.object({actie:z.literal('historie'),objectId:id,streamId:id,before:revision.nullable()}).strict(),
 z.object({actie:z.literal('registreren'),objectId:id,streamId:id.nullable(),payerId:id,side:brokerageSide,expectedRevision:z.number().int().min(0).max(2147483645),payload:brokeragePayload}).strict()
]).refine(c=>c.actie!=='registreren'||(c.streamId===null?c.expectedRevision===0&&c.payload.status==='concept':c.expectedRevision>0)).refine(c=>c.actie!=='gekoppeld'||(c.scope==='relatie'?c.objectId===null:c.objectId!==null));
export type BrokerageCommand=z.infer<typeof brokerageCommand>;
export const brokerageSummary=z.object({id,object_id:id,payer_id:id,payer_side:brokerageSide,revision,status:brokerageStatus,gross_cents:z.number().int().min(0).max(100000000000000),bito_share_bp:z.number().int().min(0).max(10000)}).strict();
export const brokerageRevision=z.object({...fields,stream_id:id,revision,gross_cents:z.number().int().min(0).max(100000000000000),created_by:id,created_at:z.string().min(1).max(80)}).strict().refine(r=>brokeragePayload.safeParse(revisionPayload(r)).success);
export type BrokerageSummary=z.infer<typeof brokerageSummary>;
export type BrokerageRevision=z.infer<typeof brokerageRevision>;
export function revisionPayload(r:Record<string,unknown>):BrokeragePayload{
 const entries=Object.keys(fields).map(k=>[k,r[k]]);
 return brokeragePayload.parse(Object.fromEntries(entries));
}
export const brokerageLinkedItem=brokerageSummary.extend({bid_id:id.nullable(),deal_id:id.nullable(),partner_share_bp:bp.nullable()}).strict();
export type BrokerageLinkedItem=z.infer<typeof brokerageLinkedItem>;
export const brokerageResult=z.discriminatedUnion('actie',[
 z.object({actie:z.literal('gekoppeld'),objectId:id.nullable(),scope:brokerageLinkedScope,targetId:id,items:z.array(brokerageLinkedItem).max(50)}).strict(),
 z.object({actie:z.literal('lezen'),objectId:id,items:z.array(brokerageSummary).max(50)}).strict(),
 z.object({actie:z.literal('historie'),objectId:id,streamId:id,items:z.array(brokerageRevision).max(50)}).strict(),
 z.object({actie:z.literal('registreren'),objectId:id,streamId:id,revision}).strict()
]);
export type BrokerageResult=z.infer<typeof brokerageResult>;
export type BrokerageClient=(command:BrokerageCommand,signal?:AbortSignal)=>Promise<BrokerageResult>;
export function validateBrokerageResult(command:BrokerageCommand,raw:unknown):BrokerageResult{
 const r=brokerageResult.parse(raw);
 if(r.actie!==command.actie||r.objectId!==command.objectId)throw Error('Onjuiste objectkoppeling');
 if(r.actie==='gekoppeld'&&command.actie==='gekoppeld'){
  if(r.scope!==command.scope||r.targetId!==command.targetId||r.items.some((i,n)=> (n>0&&i.id<=r.items[n-1].id)||(command.after!==null&&i.id<=command.after)||(command.objectId!==null&&i.object_id!==command.objectId)||(command.scope==='deal'&&(i.deal_id!==command.targetId||i.partner_share_bp!==null))||(command.scope==='bod'&&(i.bid_id!==command.targetId||i.partner_share_bp!==null))||(command.scope==='relatie'&&i.payer_id!==command.targetId&&i.partner_share_bp===null)))throw Error('Onjuiste dossierkoppeling');
 }
 if(r.actie==='lezen'&&command.actie==='lezen'){
  if(r.items.some(i=>i.object_id!==command.objectId||(command.after!==null&&i.id<=command.after))||r.items.some((i,n)=>n>0&&i.id<=r.items[n-1].id))throw Error('Onjuiste lijst');
 }
 if(r.actie==='historie'&&command.actie==='historie'){
  if(r.streamId!==command.streamId||r.items.some(i=>i.stream_id!==r.streamId||(command.before!==null&&i.revision>=command.before))||r.items.some((i,n)=>n>0&&i.revision>=r.items[n-1].revision))throw Error('Onjuiste historie');
 }
 if(r.actie==='registreren'&&command.actie==='registreren'&&((command.streamId!==null&&r.streamId!==command.streamId)||r.revision!==command.expectedRevision+1))throw Error('Registratie niet bevestigd');
 return r;
}
