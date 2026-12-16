import {berekenAanbodvolume,type AanbodObject} from './aanbodvolume';
import {summarizeUnifiedFees,type UnifiedFeeRecord} from '@/lib/lifecycle/feeReporting';
import type {BeheerstItem} from './aandachtReview';

/** Presentation-only contract: authority and completeness must be established by caller.
 * Null means unavailable, zero is a known value. Never supply a paginated subset. */
export interface CockpitMetrics {
 activeOfferCents:number|null;
 unpricedEntries:number|null;
 activeObjects:number|null;
 expectedFeeCents:number|null;
 realizedFeeCents:number|null;
 realizedYear:number;
 overdueTasks:number|null;
 taskScope:'visible'|'own';
 attentionRequired:number|null;
 attentionPlanned:number|null;
 attentionWaiting:number|null;
 attentionDeferred:number|null;
}
type Input={
 objects:AanbodObject[]|null;
 fees:UnifiedFeeRecord[]|null;
 year:number;
 overdueTasks:number|null;
 taskScope:CockpitMetrics['taskScope'];
 attention:{required:number;managed:BeheerstItem[]|null}|null;
};
const cents=(n:number|null)=>n!==null&&Number.isFinite(n)&&n>=0&&n<=1e12?Math.round(n*100):null;
export function buildCockpitMetrics(input:Input):CockpitMetrics{
 const aanbod=input.objects===null?null:berekenAanbodvolume(input.objects);
 const fees=input.fees===null?null:summarizeUnifiedFees(input.fees,input.year);
 const managed=input.attention?.managed??null;
 return {
  activeOfferCents:cents(aanbod?.totaal??null),
  unpricedEntries:aanbod?.zonderVraagprijs??null,
  activeObjects:input.objects?.length??null,
  expectedFeeCents:cents(fees?.pipelineBedrag??null),
  realizedFeeCents:cents(fees?.gerealiseerdBedrag??null),
  realizedYear:input.year,
  overdueTasks:input.overdueTasks,
  taskScope:input.taskScope,
  attentionRequired:input.attention?.required??null,
  attentionPlanned:managed===null?null:managed.filter(x=>x.mode==='gepland').length,
  attentionWaiting:managed===null?null:managed.filter(x=>x.mode==='wachten').length,
  attentionDeferred:managed===null?null:managed.filter(x=>x.mode==='uitgesteld').length,
 };
}
