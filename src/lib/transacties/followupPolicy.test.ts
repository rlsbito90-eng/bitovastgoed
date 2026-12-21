import {describe,it,expect} from 'vitest';
import {deriveTransactionFollowup,deliveryDecisions,type FollowupScope} from './followupPolicy';
import type {TransactionSnapshot} from './contract';
type S=Parameters<typeof deriveTransactionFollowup>[0];
const base:S={status:{transaction_id:'t',object_id:'o',deal_id:'d',phase:'closing',disposition:'active',revision:4,required_signatures:2,confirmed_signatures:2,authority_review_open:false,closing_review_open:false,premature_legacy_close:false,contractual_delivery_date:'2026-12-22',target_delivery_date:'2026-12-21',confirmed_delivery_date:'2026-12-21',delivered_at:null,financial_closed_at:null},
 closing:{notary_party_id:null,notary_contact_name:null,notified_at:null,notified_date:null,signed_contract_delivered_at:null,signed_contract_delivered_date:null,confirmed_delivery_at:'2026-12-21T09:00:00+01:00'},
 financial:{forecast_ex_vat:100,agreed_ex_vat:100,due_ex_vat:100,own_ex_vat:100,issued_ex_vat:0,issued_gross:0,received_gross:0,open_invoiced_gross:0,earliest_open_invoice_due_date:null},
 followups:[{slot:'notary:delivery',label:'Levering',due_date:'2026-12-21',state:'pending'}],invoices:[]};
const scope:FollowupScope={objectId:'o',dealId:'d',objectActive:true,dealActive:true};
const after=new Date('2026-12-21T09:00:00Z');
const run=(s=base,sc:FollowupScope=scope,now=after)=>deriveTransactionFollowup(s,sc,now);
describe('Canonical delivery and payment advisory projection',()=>{
 it('exposes all four explicit outcomes only once confirmed appointment time arrives',()=>{
  expect(run(base,scope,new Date('2026-12-21T07:59:59Z')).delivery).toBe('scheduled');
  expect(run().delivery).toBe('due');expect(deliveryDecisions.map(x=>x.id)).toEqual(['confirmed','postponed','unconfirmed','failed']);expect(run().weight).toBeNull();
 });
 it('does not imply a time for date-only appointments; uses Amsterdam next local day',()=>{
  const v={...base,closing:{...base.closing!,confirmed_delivery_at:null}};
  expect(run(v,scope,new Date('2026-12-21T22:59:59Z')).delivery).toBe('scheduled');
  expect(run(v,scope,new Date('2026-12-21T23:00:00Z')).delivery).toBe('due');
 });
 it('suppresses missing scope, mismatched deal, archived parent, suspended or failed transaction',()=>{
  expect(run(base,null).state).toBe('unverified');
  expect(run(base,{...scope!,dealId:'other'}).state).toBe('unverified');
  expect(run(base,{...scope!,objectActive:false}).state).toBe('suppressed');
  expect(run(base,{...scope!,dealActive:false}).state).toBe('suppressed');
  for(const disposition of ['suspended','withdrawn','rescinded'] as const)expect(run({...base,status:{...base.status,disposition}}).state).toBe('suppressed');
 });
 it('rollback removes due delivery prompt; reschedule reads only new canonical followup',()=>{
  expect(run({...base,status:{...base.status,phase:'draft'}}).delivery).toBe('none');
  const moved={...base,status:{...base.status,confirmed_delivery_date:'2026-12-23'},closing:{...base.closing!,confirmed_delivery_at:'2026-12-23T09:00:00+01:00'}};
  expect(run(moved).delivery).toBe('review');
  expect(run({...moved,followups:[{...base.followups[0],due_date:'2026-12-23'}]}).delivery).toBe('scheduled');
 });
 it('missing or contradictory appointment is never treated as proof of delivery',()=>{
  expect(run({...base,status:{...base.status,confirmed_delivery_date:null},closing:{...base.closing!,confirmed_delivery_at:null}}).delivery).toBe('needs_schedule');
  expect(run({...base,followups:[]}).delivery).toBe('review');
  expect(run({...base,followups:[...base.followups,...base.followups]}).delivery).toBe('review');
 });
 it('100% requires actual delivery; partial payments keep financial followup separate',()=>{
  const delivered={...base,status:{...base.status,phase:'delivered' as const,delivered_at:'2026-12-21T08:30:00Z'}};
  expect(run(delivered)).toMatchObject({weight:100,delivery:'none',payment:'unbilled'});
  const partial={...delivered,financial:{...base.financial,issued_ex_vat:100,issued_gross:121,received_gross:40,open_invoiced_gross:81}};
  expect(run(partial).payment).toBe('partial');
  const zero={...partial,financial:{...partial.financial,received_gross:121,open_invoiced_gross:0}};
  expect(run(zero)).toMatchObject({state:'active',payment:'settled_review'});
  expect(run({...zero,status:{...zero.status,phase:'financially_closed',financial_closed_at:'2026-12-21T08:45:00Z'}})).toMatchObject({state:'complete',payment:'none',weight:100});
 });
 it('never invents completion from a phase or future/invalid evidence',()=>{
  expect(run({...base,status:{...base.status,phase:'delivered'}}).state).toBe('unverified');
  expect(run({...base,status:{...base.status,phase:'delivered',delivered_at:'2026-12-22T12:00:00Z'}}).state).toBe('unverified');
 });
 it('ties due invoice reminders to exact canonical issued invoice slots; no duplicate or unrelated invoice',()=>{
  const delivered={...base,status:{...base.status,phase:'delivered' as const,delivered_at:'2026-12-21T08:30:00Z'},
   invoices:[{id:'i',invoice_number:null,kind:'invoice',status:'issued',ex_vat:100,vat:21,due_date:'2026-12-21'}],
   followups:[{slot:'invoice:i:payment',label:'Betaling',due_date:'2026-12-21',state:'pending'},{slot:'invoice:other:payment',label:'Betaling',due_date:'2026-12-21',state:'pending'}]};
  expect(run(delivered).invoiceDue).toEqual(['i']);
 });
});
