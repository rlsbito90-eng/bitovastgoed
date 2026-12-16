import type {Taak} from '@/data/mock-data';
import type {TodayWorkGroups} from '@/lib/tasks/workView';
import type {AandachtItem} from './aandacht';
import type {BeheerstItem} from './aandachtReview';
import {lopendeFaseVerdeling,gerealiseerdeCourtagePerMaand,komendeBodGeldigheid} from './cockpit';
import type {LopendeTransactiesOverzicht} from './lopendeTransacties';
import type {UnifiedFeeRecord} from '@/lib/lifecycle/feeReporting';

type Input={
 work:TodayWorkGroups|null;
 attention:{items:AandachtItem[];beheerst:BeheerstItem[]|null}|null;
 transactions:LopendeTransactiesOverzicht|null;
 validity:ReturnType<typeof komendeBodGeldigheid>|null;
 fees:UnifiedFeeRecord[]|null;
 year:number;
 context:(t:Taak)=>string|null;
 planDate:(t:Taak)=>string|null;
 party:(id:string)=>string|null;
 sellerMessages?:number|null;
 submissions?:number|null;
 viewings?:number|null;
};
const cents=(n:number|null|undefined)=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1e12?Math.round(n*100):null;
const count=(n:number|null|undefined)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=1e7?n:null;
const workKinds=[['overdue','achterstallig'],['rolledOver','doorgeschoven'],['today','vandaag']] as const;
const modeMap={gepland:'planned',wachten:'waiting',uitgesteld:'deferred'} as const;

/** Shared read-only projection of the SAME canonical dashboard selections.
 * Caller must establish full source coverage and authorization; no access
 * authority, review grant or account ID may be inferred from these inputs.
 * No raw review key, contact history or hidden records leave this boundary. */
export function projectCockpitCommercial(input:Input){
 const work=input.work===null?null:workKinds.map(([kind,key])=>{
  const items=input.work![key];
  return {kind,total:items.length,items:items.slice(0,5).map(t=>({
   id:t.id,title:t.titel,context:input.context(t),date:kind==='overdue'?t.deadline??null:input.planDate(t)??t.deadline??null,
  }))};
 });
 const attentionItem=(i:AandachtItem,managed?:BeheerstItem)=>({
  id:i.objectId,title:i.titel,signal:i.label,nextAction:i.volgendeActie,
  mode:managed?modeMap[managed.mode]:'required' as const,
  reviewOn:managed?.reviewOn??null,reason:managed?.reason??null,
  mayDefer:false,reviewRevision:null,
 });
 const allTransactions=input.transactions;
 // An already-truncated selection is not a complete source for phase totals.
 const complete=allTransactions!==null&&allTransactions.items.length===allTransactions.totaal;
 const transactions=complete?allTransactions.items.slice(0,3).map(t=>{
  const action=t.volgendeActie??t.objectOpvolging;
  return {id:t.objectId,title:t.objectTitel,buyer:t.koper,latestBidCents:cents(t.laatsteBod?.bedrag),latestBidStatus:t.laatsteBod?.status??null,
   stage:t.fase,nextAction:action?(t.volgendeActie?'':'Objectopvolging: ')+action.tekst:null,
   nextDate:action?.datum??null,overdue:action?.verlopen??false};
 }):null;
 const validity=input.validity;
 const validBids=validity!==null&&validity.ongeldigeRegistraties===0;
 const months=input.fees===null?null:gerealiseerdeCourtagePerMaand(input.fees,input.year).map(cents);
 return {
  work,
  attention:input.attention===null?null:[
   ...input.attention.items.slice(0,20).map(i=>attentionItem(i)),
   ...(input.attention.beheerst??[]).slice(0,20).map(m=>attentionItem(m.item,m)),
  ],
  attentionTotal:input.attention?.items.length??null,
  attentionManagedTotal:input.attention?.beheerst?.length??null,
  transactions,transactionsTotal:complete?allTransactions.totaal:null,
  bidValidity:validBids?validity.items.slice(0,20).map(b=>({id:b.id,objectId:b.objectId,title:b.objectTitel,party:input.party(b.relatieId),amountCents:cents(b.bedrag),day:b.datum,time:b.tijd?.slice(0,5)??null})):null,
  bidValidityTotal:validBids?validity.items.length:null,
  monthlyFeeCents:months!==null&&months.every(x=>x!==null)?months as number[]:null,
  stageCounts:complete?lopendeFaseVerdeling(allTransactions.items).map(f=>({stage:f.fase,count:f.aantal})):null,
  sellerMessages:count(input.sellerMessages),submissions:count(input.submissions),viewings:count(input.viewings),
 };
}
