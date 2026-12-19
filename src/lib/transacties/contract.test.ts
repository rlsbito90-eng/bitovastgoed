import { describe,it,expect } from 'vitest';
import { dateLabel,money,phaseLabels,transactionListSchema,transactionSnapshotSchema,transactionStartListSchema,transactionStartReceiptSchema } from './contract';
describe('Transactiebeheer gegevenscontract',()=>{
 it('gebruikt geen fictieve nul voor onbekende bedragen',()=>{expect(money(null)).toBe('—');expect(money(0)).not.toBe('—');});
 it('preserveert een datum zonder fictief tijdstip',()=>{expect(dateLabel('2027-01-31')).toMatch(/31.*jan.*2027/);expect(dateLabel(null)).toBe('—');expect(dateLabel('2027-02-31')).toBe('—');});
 it('onderscheidt levering van financiële afronding',()=>{expect(phaseLabels.delivered).not.toBe(phaseLabels.financially_closed);});
 it('weigert ongeldige versies en lege snapshots',()=>{expect(transactionListSchema.safeParse({schema_version:2,items:[],next_cursor:null}).success).toBe(false);expect(transactionSnapshotSchema.safeParse({schema_version:1}).success).toBe(false);});
 it('accepteert een echte lege lijst zonder voorbeeldrecords',()=>{expect(transactionListSchema.parse({schema_version:1,items:[],next_cursor:null}).items).toEqual([]);});
});

describe('Afgeschermd wire-contract',()=>{
 const t='10000000-0000-4000-8000-000000000001',o='10000000-0000-4000-8000-000000000002',d='10000000-0000-4000-8000-000000000003',p='10000000-0000-4000-8000-000000000004';
 const snapshot=()=>({schema_version:1,capabilities:{can_write:true},transaction:{id:t,object_id:o,deal_id:d,revision:0,purchase_price:100000,real_estate_price:null,movable_price:null,movable_vat_rate:null,transfer_cost_type:null},
 status:{transaction_id:t,object_id:o,deal_id:d,phase:'agreed',disposition:'active',revision:0,required_signatures:0,confirmed_signatures:0,authority_review_open:false,closing_review_open:false,premature_legacy_close:false,contractual_delivery_date:null,target_delivery_date:null,confirmed_delivery_date:null,delivered_at:null,financial_closed_at:null},
 financial:{forecast_ex_vat:null,agreed_ex_vat:0,due_ex_vat:0,own_ex_vat:0,issued_ex_vat:0,issued_gross:0,received_gross:0,open_invoiced_gross:0,earliest_open_invoice_due_date:null},
 parties:[{id:p,role:'buyer',legal_name:'Test',capacity:'unknown',identity_verified_at:null,identity_evidence:'not retained'}],contracts:[],signers:[],closing:null,conditions:[],issues:[],fees:[],fee_agreements:[],fee_splits:[],invoices:[],payments:[],deadlines:[],followups:[],documents:[],timeline:[]});
 it('verwijdert niet-geprojecteerde velden',()=>{expect(transactionSnapshotSchema.parse(snapshot()).parties[0]).not.toHaveProperty('identity_evidence');});
 it('weigert verkeerde dossieridentiteit',()=>{const v=snapshot();v.status.transaction_id=p;expect(transactionSnapshotSchema.safeParse(v).success).toBe(false);});
 it('weigert schrijfrecht op financieel afgerond dossier',()=>{const v=snapshot();v.status.phase='financially_closed';expect(transactionSnapshotSchema.safeParse(v).success).toBe(false);});
 it('vereist expliciete lees- of schrijfcapaciteit',()=>{const {capabilities,...v}=snapshot();expect(transactionSnapshotSchema.safeParse(v).success).toBe(false);});
});

describe('Dossierstart vanuit werkelijk bod',()=>{
 const bid='10000000-0000-4000-8000-000000000001',deal='10000000-0000-4000-8000-000000000002',object='10000000-0000-4000-8000-000000000003',relation='10000000-0000-4000-8000-000000000004';
 const item={bid_id:bid,deal_id:deal,object_id:object,relation_id:relation,amount:'100000',accepted_at:'2025-01-01T10:00:00.123456+00:00',object_name:'Test',buyer_name:'Test'};
 it('behoudt bedrag en exacte oorspronkelijke aanvaardingsmoment als tekst',()=>{const v=transactionStartListSchema.parse({schema_version:1,deal_id:deal,items:[item]});expect(v.items[0].accepted_at).toBe(item.accepted_at);expect(v.items[0].amount).toBe('100000');});
 it('weigert een vreemd deal-id of dubbele bieding',()=>{expect(transactionStartListSchema.safeParse({schema_version:1,deal_id:object,items:[item]}).success).toBe(false);expect(transactionStartListSchema.safeParse({schema_version:1,deal_id:deal,items:[item,item]}).success).toBe(false);});
 it('weigert ongeldige bedragen',()=>{for(const amount of ['0','-1','1.25','999999999999999'])expect(transactionStartListSchema.safeParse({schema_version:1,deal_id:deal,items:[{...item,amount}]}).success).toBe(false);});
 it('accepteert alleen een echte start- of bestaande-dossierbevestiging',()=>{expect(transactionStartReceiptSchema.safeParse({schema_version:1,transaction_id:object,request_id:bid,outcome:'existing'}).success).toBe(true);expect(transactionStartReceiptSchema.safeParse({schema_version:1,transaction_id:object,request_id:bid,outcome:'pending'}).success).toBe(false);});
});
