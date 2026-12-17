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
const row = z.record(z.string(),z.unknown());
const nullableString = z.string().nullable();
const finance = z.object({
 forecast_ex_vat:amount.nullable(), agreed_ex_vat:amount, due_ex_vat:amount, own_ex_vat:amount,
 issued_ex_vat:amount, issued_gross:amount, received_gross:amount, open_invoiced_gross:amount,
 earliest_open_invoice_due_date:nullableString,
}).passthrough();
const status = z.object({
 transaction_id:id, object_id:id, deal_id:id, phase:phaseSchema, disposition:dispositionSchema,
 revision:z.number().int().nonnegative(), required_signatures:z.number().int().nonnegative(),
 confirmed_signatures:z.number().int().nonnegative(), authority_review_open:z.boolean(),
 closing_review_open:z.boolean(), premature_legacy_close:z.boolean(),
 contractual_delivery_date:nullableString,target_delivery_date:nullableString,confirmed_delivery_date:nullableString,
 delivered_at:nullableString,financial_closed_at:nullableString,
}).passthrough();
export const transactionSnapshotSchema = z.object({
 schema_version:z.literal(1),
 transaction:z.object({id,object_id:id,deal_id:id,revision:z.number().int().nonnegative(),purchase_price:amount,
 real_estate_price:amount.nullable(),movable_price:amount.nullable(),movable_vat_rate:amount.nullable(),
 transfer_cost_type:nullableString}).passthrough(),
 status,financial:finance,parties:z.array(row),contracts:z.array(row),signers:z.array(row),closing:row.nullable(),
 conditions:z.array(row),issues:z.array(row),fees:z.array(row),fee_agreements:z.array(row),fee_splits:z.array(row),
 invoices:z.array(row),payments:z.array(row),deadlines:z.array(row),followups:z.array(row),documents:z.array(row),timeline:z.array(row),
}).superRefine((v,ctx)=>{
 if(v.transaction.id!==v.status.transaction_id || v.transaction.object_id!==v.status.object_id || v.transaction.deal_id!==v.status.deal_id || v.transaction.revision!==v.status.revision)
 ctx.addIssue({code:'custom',message:'Dossieridentiteit of versie wijkt af'});
});
export const transactionListSchema = z.object({
 schema_version:z.literal(1), items:z.array(z.object({
 transaction_id:id,object_id:id,deal_id:id,object_name:z.string(),phase:phaseSchema,disposition:dispositionSchema,
 purchase_price:amount,financial:finance,contractual_delivery_date:nullableString,confirmed_delivery_date:nullableString,
 }).passthrough()),
 next_cursor:z.string().nullable(),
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
  return Number.isNaN(d.getTime())?'—':new Intl.DateTimeFormat('nl-NL',{dateStyle:'medium',timeZone:'UTC'}).format(d);
 }
 const d=new Date(value);
 return Number.isNaN(d.getTime())?'—':new Intl.DateTimeFormat('nl-NL',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Amsterdam'}).format(d);
}
export function textLabel(value:unknown):string {return typeof value==='string' && value.trim()?value:'—';}
export const roleLabels:Record<string,string>={buyer:'Koper',seller:'Verkoper',intermediary:'Bemiddelaar',notary:'Notaris',partner:'Partner'};
export const stateLabels:Record<string,string>={draft:'Concept',sent:'Verzonden',signed:'Ondertekend',pending:'Open',confirmed:'Bevestigd',declined:'Geweigerd',withdrawn:'Ingetrokken',superseded:'Vervangen',unverified:'Niet geverifieerd',verified:'Geverifieerd',rejected:'Afgewezen',not_applicable:'Niet van toepassing',required:'Verplicht',optional:'Optioneel',satisfied:'Voldaan',waived:'Vrijgesteld',invoked:'Ingeroepen',issued:'Verzonden',void:'Vervallen',invoice:'Factuur',credit:'Creditnota',receipt:'Ontvangst',refund:'Terugbetaling',cancelled:'Geannuleerd',not_started:'Niet gestart',notified:'Geïnformeerd',in_progress:'In behandeling',ready:'Gereed',completed:'Voltooid'};
export function statusLabel(v:unknown){return typeof v==='string'?(stateLabels[v]??v):'—';}
