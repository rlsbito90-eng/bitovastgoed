import { z } from 'zod';

export const phaseSchema = z.enum(['agreed','draft','sent','signed','closing','delivered','financially_closed']);
export type TransactionPhase = z.infer<typeof phaseSchema>;
export const phaseLabels: Record<TransactionPhase,string> = {
 agreed:'Commerciële overeenstemming', draft:'Koopovereenkomst – concept', sent:'Ter ondertekening',
 signed:'Volledig ondertekend', closing:'Closing / notaris', delivered:'Notarieel geleverd', financially_closed:'Financieel afgerond',
};
export const phaseOrder = phaseSchema.options;
export const dispositionSchema = z.enum(['active','suspended','withdrawn','rescinded']);
export const dispositionLabels = {active:'Actief',suspended:'Opgeschort',withdrawn:'Ingetrokken',rescinded:'Ontbonden'} as const;
const id = z.uuid();
const amount = z.number().finite();
const nullableString = z.string().nullable();
const finance = z.object({
 forecast_ex_vat:amount.nullable(), agreed_ex_vat:amount, due_ex_vat:amount, own_ex_vat:amount,
 issued_ex_vat:amount, issued_gross:amount, received_gross:amount, open_invoiced_gross:amount,
 earliest_open_invoice_due_date:nullableString,
});
const status = z.object({
 transaction_id:id, object_id:id, deal_id:id, phase:phaseSchema, disposition:dispositionSchema,
 revision:z.number().int().nonnegative(), required_signatures:z.number().int().nonnegative(),
 confirmed_signatures:z.number().int().nonnegative(), authority_review_open:z.boolean(),
 closing_review_open:z.boolean(), premature_legacy_close:z.boolean(),
 contractual_delivery_date:nullableString,target_delivery_date:nullableString,confirmed_delivery_date:nullableString,
 delivered_at:nullableString,financial_closed_at:nullableString,
});
export const transactionSnapshotSchema = z.object({
 schema_version:z.literal(1),
 capabilities:z.object({can_write:z.boolean()}),
 transaction:z.object({id,object_id:id,deal_id:id,revision:z.number().int().nonnegative(),purchase_price:amount,
 real_estate_price:amount.nullable(),movable_price:amount.nullable(),movable_vat_rate:amount.nullable(),
 transfer_cost_type:nullableString}),
 status,financial:finance,
 parties:z.array(z.object({id,role:z.string(),legal_name:z.string(),capacity:z.string(),identity_verified_at:nullableString})),
 contracts:z.array(z.object({id,version:z.number().int(),status:z.string(),sent_at:nullableString,signed_at:nullableString,signature_deadline:nullableString,signature_deadline_date:nullableString})),
 signers:z.array(z.object({id,contract_id:id,party_id:id,name:z.string(),signing_order:z.number().int(),status:z.string(),authority_status:z.string(),deadline:nullableString,deadline_date:nullableString,signed_at:nullableString})),
 closing:z.object({notary_party_id:id.nullable(),notary_contact_name:nullableString,notified_at:nullableString,notified_date:nullableString,signed_contract_delivered_at:nullableString,signed_contract_delivered_date:nullableString,confirmed_delivery_at:nullableString}).nullable(),
 conditions:z.array(z.object({id,label:z.string(),applicability:z.string(),amount:amount.nullable(),status:z.string()})),
 issues:z.array(z.object({id,label:z.string(),applicability:z.string(),resolved_at:nullableString,blocking:z.boolean()})),
 fees:z.array(z.object({id,ex_vat:amount,agreed_ex_vat:amount,own_ex_vat:amount,issued_gross:amount,received_gross:amount,open_invoiced_gross:amount})),
 fee_agreements:z.array(z.object({id,payer_party_id:id,ex_vat:amount,agreed_at:nullableString,payment_terms:nullableString})),
 fee_splits:z.array(z.object({id,partner_party_id:id,amount_ex_vat:amount,paid_at:nullableString})),
 invoices:z.array(z.object({id,invoice_number:nullableString,kind:z.string(),status:z.string(),ex_vat:amount,vat:amount,due_date:nullableString})),
 payments:z.array(z.object({id,amount,direction:z.string(),received_at:nullableString})),
 deadlines:z.array(z.object({id,slot:z.string(),label:z.string(),calculated_date:nullableString,override_date:nullableString,status:z.string(),confirmed_at:nullableString})),
 followups:z.array(z.object({slot:z.string(),label:z.string(),due_date:nullableString,state:z.string()})),
 documents:z.array(z.object({id,kind:z.string(),contract_id:id.nullable()})),
 timeline:z.array(z.object({revision:z.number().int().nonnegative(),action:z.string(),occurred_at:z.string()})),
}).superRefine((v,ctx)=>{
 if(v.transaction.id!==v.status.transaction_id || v.transaction.object_id!==v.status.object_id || v.transaction.deal_id!==v.status.deal_id || v.transaction.revision!==v.status.revision)
 ctx.addIssue({code:'custom',message:'Dossieridentiteit of versie wijkt af'});
 const contractIds=new Set(v.contracts.map(x=>x.id)),partyIds=new Set(v.parties.map(x=>x.id));
 if(v.signers.some(x=>!contractIds.has(x.contract_id)||!partyIds.has(x.party_id))||v.documents.some(x=>x.contract_id!==null&&!contractIds.has(x.contract_id))||v.fee_agreements.some(x=>!partyIds.has(x.payer_party_id))||v.fee_splits.some(x=>!partyIds.has(x.partner_party_id))||(v.closing?.notary_party_id&&!partyIds.has(v.closing.notary_party_id)))ctx.addIssue({code:'custom',message:'Dossierrelatie wijkt af'});
 if(v.capabilities.can_write&&(v.status.disposition!=='active'||v.status.phase==='financially_closed'))ctx.addIssue({code:'custom',message:'Ongeldige schrijfrechten'});
});
export const transactionListSchema = z.object({
 schema_version:z.literal(1), items:z.array(z.object({
 transaction_id:id,object_id:id,deal_id:id,object_name:z.string(),phase:phaseSchema,disposition:dispositionSchema,
 purchase_price:amount,financial:finance,contractual_delivery_date:nullableString,confirmed_delivery_date:nullableString,
 })),
 next_cursor:id.nullable(),
});
export type TransactionSnapshot=z.infer<typeof transactionSnapshotSchema>;
export type TransactionList=z.infer<typeof transactionListSchema>;
export type TransactionRow=Record<string,unknown>;
export function money(value: unknown): string {
 return typeof value==='number' && Number.isFinite(value) ? new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(value) : '—';
}
export function dateLabel(value:unknown):string {
 if(typeof value!=='string' || !value) return '—';
 if(/^\d{4}-\d{2}-\d{2}$/.test(value)) {
  const d=new Date(value+'T00:00:00Z');
  return Number.isNaN(d.getTime())||d.toISOString().slice(0,10)!==value?'—':new Intl.DateTimeFormat('nl-NL',{dateStyle:'medium',timeZone:'UTC'}).format(d);
 }
 const d=new Date(value);
 return Number.isNaN(d.getTime())?'—':new Intl.DateTimeFormat('nl-NL',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Amsterdam'}).format(d);
}
export function textLabel(value:unknown):string {return typeof value==='string' && value.trim()?value:'—';}
export const roleLabels:Record<string,string>={buyer:'Koper',seller:'Verkoper',intermediary:'Bemiddelaar',notary:'Notaris',partner:'Partner'};
export const stateLabels:Record<string,string>={draft:'Concept',sent:'Verzonden',signed:'Ondertekend',pending:'Open',confirmed:'Bevestigd',declined:'Geweigerd',withdrawn:'Ingetrokken',superseded:'Vervangen',unverified:'Niet geverifieerd',verified:'Geverifieerd',rejected:'Afgewezen',not_applicable:'Niet van toepassing',required:'Verplicht',optional:'Optioneel',satisfied:'Voldaan',waived:'Vrijgesteld',invoked:'Ingeroepen',issued:'Verzonden',void:'Vervallen',invoice:'Factuur',credit:'Creditnota',receipt:'Ontvangst',refund:'Terugbetaling',cancelled:'Geannuleerd',not_started:'Niet gestart',notified:'Geïnformeerd',in_progress:'In behandeling',ready:'Gereed',completed:'Voltooid'};
export function statusLabel(v:unknown){return typeof v==='string'?(stateLabels[v]??v):'—';}

export const transactionIdSchema=id;
export const operatorActionSchema=z.enum(['verify_party','resolve_issue','confirm_condition']);
export type OperatorAction=z.infer<typeof operatorActionSchema>;
export const commandReceiptSchema=z.object({schema_version:z.literal(1),transaction_id:id,request_id:id,revision:z.number().int().nonnegative()});
export type TransactionCommand={revision:number;request_id:string;action:OperatorAction;subject_id:string;occurred_at:string;evidence:string;data:Record<string,string>};

export const transactionStartCandidateSchema=z.object({
 bid_id:id,deal_id:id,object_id:id,relation_id:id,object_name:z.string(),buyer_name:z.string(),
 amount:z.string().regex(/^[1-9][0-9]{0,13}$/).refine(v=>Number(v)<=90071992547409),
 accepted_at:z.string().refine(v=>Number.isFinite(Date.parse(v))),
});
export const transactionStartListSchema=z.object({schema_version:z.literal(1),deal_id:id,items:z.array(transactionStartCandidateSchema)}).superRefine((v,ctx)=>{
 const seen=new Set<string>();
 for(const item of v.items){
  if(item.deal_id!==v.deal_id||seen.has(item.bid_id))ctx.addIssue({code:'custom',message:'Onjuiste biedingsselectie'});
  seen.add(item.bid_id);
 }
});
export const transactionStartReceiptSchema=z.object({schema_version:z.literal(1),transaction_id:id,request_id:id,outcome:z.enum(['created','existing'])});
export type TransactionStartCandidate=z.infer<typeof transactionStartCandidateSchema>;
export type TransactionStartRequest=Pick<TransactionStartCandidate,'bid_id'|'deal_id'|'object_id'|'relation_id'|'amount'|'accepted_at'>&{request_id:string;evidence:string};
