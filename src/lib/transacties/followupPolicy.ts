import type {TransactionSnapshot} from './contract';

// Read model only. Canonical transaction/deadline/payment records remain the source of truth.
type Snapshot=Pick<TransactionSnapshot,'status'|'closing'|'financial'|'followups'|'invoices'>;
export type FollowupScope={objectId:string;dealId:string;objectActive:boolean;dealActive:boolean}|null;
export type DeliveryDecision='confirmed'|'postponed'|'unconfirmed'|'failed';
export const deliveryDecisions:ReadonlyArray<{id:DeliveryDecision;label:string;effect:string}>=[
 {id:'confirmed',label:'Ja, notarieel geleverd',effect:'Bevestig de feitelijke levering met bewijs; sluit de leveringsopvolging en start financiële opvolging.'},
 {id:'postponed',label:'Uitgesteld',effect:'Vervang de passeerafspraak; verouderde leveringsherinneringen vervallen.'},
 {id:'unconfirmed',label:'Nog niet bevestigd',effect:'Laat de levering open en plan één nieuwe controledatum; geen levering of courtage boeken.'},
 {id:'failed',label:'Deal niet doorgegaan',effect:'Registreer het beëindigen van deze transactie met reden; laat automatische vervolgmeldingen vervallen. Andere deals blijven ongemoeid.'},
];
const amsterdamDay=(d:Date)=>{
 const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d);
 return ['year','month','day'].map(k=>p.find(x=>x.type===k)?.value).join('-');
};
function isDay(v:string|null):v is string{
 if(!v||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
 const d=new Date(v+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;
}
const timestamp=(v:string|null|undefined)=>{
 if(!v||!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(v))return null;
 const n=Date.parse(v);return Number.isFinite(n)?n:null;
};
export function deriveTransactionFollowup(snapshot:Snapshot,scope:FollowupScope,now:Date){
 const s=snapshot.status, f=snapshot.financial;
 const none={delivery:'none' as const,deliveryDate:null as string|null,payment:'none' as const,invoiceDue:[] as string[],weight:null as number|null};
 if(!scope||scope.objectId!==s.object_id||scope.dealId!==s.deal_id||!Number.isFinite(now.getTime()))return {...none,state:'unverified' as const};
 if(!scope.objectActive||!scope.dealActive||s.disposition!=='active')return {...none,state:'suppressed' as const};
 const today=amsterdamDay(now),actual=timestamp(s.delivered_at),closed=timestamp(s.financial_closed_at);
 if((s.delivered_at&&actual===null)||(s.financial_closed_at&&closed===null)||(actual!==null&&actual>now.getTime())||(closed!==null&&(actual===null||closed<actual||closed>now.getTime())))return {...none,state:'unverified' as const};
 if(closed!==null&&s.phase==='financially_closed')return {...none,state:'complete' as const,weight:100};
 if(s.phase==='financially_closed'||(s.phase==='delivered')!==(actual!==null))return {...none,state:'unverified' as const};
 let delivery:'none'|'scheduled'|'due'|'needs_schedule'|'review'='none',deliveryDate:string|null=null;
 if(actual===null&&['signed','closing'].includes(s.phase)){
   const confirmed=s.confirmed_delivery_date,at=timestamp(snapshot.closing?.confirmed_delivery_at);
   const canonical=snapshot.followups.filter(x=>x.slot==='notary:delivery'&&x.state==='pending');
   if(canonical.length>1||((confirmed!==null&&!isDay(confirmed)))||(snapshot.closing?.confirmed_delivery_at&&(at===null||!confirmed||amsterdamDay(new Date(at))!==confirmed)))delivery='review';
   else if(confirmed&&canonical.length===1&&canonical[0].due_date===confirmed){
    deliveryDate=confirmed;
    // Date-only evidence cannot establish an hour; ask only after that local day has ended.
    delivery=(at!==null?now.getTime()>=at:today>confirmed)?(s.phase==='closing'?'due':'review'):'scheduled';
   }else if(confirmed)delivery='review';
   else delivery='needs_schedule';
 }
 let payment:'none'|'unbilled'|'outstanding'|'partial'|'settled_review'|'review'='none';
 let invoiceDue:string[]=[];
 if(actual!==null){
   const amounts=[f.due_ex_vat,f.issued_gross,f.received_gross,f.open_invoiced_gross];
   if(amounts.some(n=>!Number.isFinite(n)||n<0))payment='review';
   else if(f.open_invoiced_gross>0){payment=f.received_gross>0?'partial':'outstanding';}
   else if(f.due_ex_vat>0&&f.issued_gross===0)payment='unbilled';
   else payment='settled_review'; // zero balance is not the canonical financial-close event.
   invoiceDue=snapshot.followups.filter(x=>x.state==='pending'&&isDay(x.due_date)&&x.due_date<=today)
    .flatMap(x=>{const m=/^invoice:([^:]+):payment$/.exec(x.slot);return m&&snapshot.invoices.some(i=>i.id===m[1]&&i.status==='issued'&&i.kind==='invoice')?[m[1]]:[];});
   invoiceDue=[...new Set(invoiceDue)];
 }
 return {state:'active' as const,delivery,deliveryDate,payment,invoiceDue,weight:actual!==null?100:null};
}
