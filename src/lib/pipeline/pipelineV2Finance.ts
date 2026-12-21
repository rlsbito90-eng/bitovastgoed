import { OBJECT_LANES } from './commercialPipelineV2';
import type { UnifiedFeeRecord } from '@/lib/lifecycle/feeReporting';
import type { Bieding } from '@/lib/biedingen/types';

export type ObjectLaneId=typeof OBJECT_LANES[number]['id'];
export type PipelineWeights=Record<ObjectLaneId,number>;
export const DEFAULT_PIPELINE_WEIGHTS:Readonly<PipelineWeights>=Object.freeze({
 intake:5,matching:10,information:20,indication_viewing:30,bidding:50,intent_dd:70,agreement:90,notary:95,
});
/** Afgerond is outside active forecast. 100% requires actual delivery, not a phase guess. */
export function validPipelineWeights(value:unknown):value is PipelineWeights {
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==OBJECT_LANES.length)return false;
 const w=value as Record<string,unknown>;
 let previous=0;
 for(const {id} of OBJECT_LANES){
  const n=w[id];if(typeof n!=='number'||!Number.isInteger(n)||n<previous||n<0||n>99)return false;
  previous=n;
 }
 return true;
}
type ObjectFact={id:string;vraagprijs?:number|null;parentObjectId?:string|null;isPortefeuille?:boolean};
type DealFact={id:string;objectId:string;relatieId:string;fase:string;isArchived?:boolean;softDeletedAt?:string};
type LinkFact={dealId:string;objectId:string};
type OfferFact=Pick<Bieding,'id'|'objectId'|'relatieId'|'dealId'|'bedrag'|'currency'|'status'|'richting'|'offerType'|'bodKarakter'>;
export type FinanceSelection={id:string;objectId:string;projection:{lane:string}};
export type PipelineAmount={dealValue:number;potentialFee:number;weightedFee:number;count:number;missingValue:number;missingFee:number;reviewCount:number};
const empty=():PipelineAmount=>({dealValue:0,potentialFee:0,weightedFee:0,count:0,missingValue:0,missingFee:0,reviewCount:0});
const known=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
const positive=(n:unknown):n is number=>known(n)&&n>0;
type Input={selection:readonly FinanceSelection[];objects:readonly ObjectFact[];deals:readonly DealFact[];links?:readonly LinkFact[];offers:readonly OfferFact[];fees:readonly UnifiedFeeRecord[];weights:PipelineWeights;complete:boolean};
/** Canonical fee row only; never multiply a guessed asking price by a default fee. */
export type ObjectFeeProjection={potential:number|null;ambiguous:boolean;review:boolean};
export function projectObjectFees(input:Pick<Input,'objects'|'deals'|'links'|'fees'|'complete'>):Map<string,ObjectFeeProjection>{
 const result=new Map<string,ObjectFeeProjection>();
 if(!input.complete)return result;
 const byId=new Map(input.objects.map(o=>[o.id,o]));
 const portfolioRelated=new Set(input.objects.filter(o=>o.parentObjectId).flatMap(o=>[o.id,o.parentObjectId!]));
 const fees=new Map<string,UnifiedFeeRecord[]>();
 for(const fee of input.fees)fees.set(fee.objectId,[...(fees.get(fee.objectId)??[]),fee]);
 const linked=new Map<string,Set<string>>();
 for(const l of input.links??[]) { const ids=linked.get(l.dealId)??new Set<string>();ids.add(l.objectId);linked.set(l.dealId,ids); }
 const multiDealObjects=new Set<string>();
 for(const d of input.deals){
  const ids=new Set([d.objectId,...(linked.get(d.id)??[])]);
  if(ids.size>1)for(const id of ids)multiDealObjects.add(id);
 }
 for(const object of byId.values()){
  const feeRows=fees.get(object.id)??[],fee=feeRows.length===1?feeRows[0]:undefined;
  const ambiguous=portfolioRelated.has(object.id)||multiDealObjects.has(object.id)||feeRows.length>1;
  let potential:number|null=null,review=ambiguous;
  if(!ambiguous&&fee){
   if(fee.realizedAt)review=true;
   else{
    const ref=fee.feeSource==='object'?fee.objectForecastFeeReference:fee.dealFeeReference;
    if(known(ref)&&known(fee.pipelineFee)&&fee.pipelineFee===ref)potential=fee.pipelineFee;
   }
  }
  result.set(object.id,{potential,ambiguous,review});
 }
 return result;
}
/** One economic opportunity per object, never per candidate. Partial amounts are labelled, not silently zeroed.
 * A portfolio/linked multi-object deal requires explicit allocation; never double count a package. */
export function projectPipelineFinance(input:Input){
 const total=empty();
 const lanes=Object.fromEntries(OBJECT_LANES.map(l=>[l.id,empty()])) as Record<ObjectLaneId,PipelineAmount>;
 if(!input.complete||!validPipelineWeights(input.weights))return {ready:false as const,total,lanes};
 const byId=new Map(input.objects.map(o=>[o.id,o]));
 const objectFees=projectObjectFees(input);
 const seen=new Set<string>();
 const add=(a:PipelineAmount,value:number|null,fee:number|null,weight:number,review:boolean)=>{
   a.count++;if(value===null)a.missingValue++;else a.dealValue+=value;
   if(fee===null)a.missingFee++;else {a.potentialFee+=fee;a.weightedFee+=fee*weight/100;}
   if(review)a.reviewCount++;
 };
 for(const row of input.selection){
  const lane=row.projection.lane as ObjectLaneId;
  if(!Object.prototype.hasOwnProperty.call(lanes,lane)||seen.has(row.objectId))continue;
  seen.add(row.objectId);
  const object=byId.get(row.objectId),fee=objectFees.get(row.objectId);
  const ambiguous=!object||fee?.ambiguous===true;
  let value:number|null=null, potential=fee?.potential??null,review=ambiguous||fee?.review===true;
  if(!ambiguous&&object){
   // Agreed price only from one positive accepted formal EUR buyer bid linked to one exact active deal.
   const accepted=input.offers.filter(b=>b.objectId===object.id&&b.status==='geaccepteerd');
   if(accepted.length){
    const b=accepted[0]; const d=input.deals.filter(d=>d.id===b.dealId&&d.objectId===object.id&&d.relatieId===b.relatieId&&!d.isArchived&&!d.softDeletedAt&&!['afgerond','afgevallen'].includes(d.fase));
    if(accepted.length===1&&b.richting==='van_koper'&&b.bodKarakter==='formeel'&&b.offerType!=='indicatief'&&b.currency==='EUR'&&positive(b.bedrag)&&d.length===1)value=b.bedrag;
    else review=true; // Never replace an ambiguous accepted price with an apparently verified asking price.
   } else if(positive(object.vraagprijs))value=object.vraagprijs;
  }
  add(total,value,potential,input.weights[lane],review);
  add(lanes[lane],value,potential,input.weights[lane],review);
 }
 return {ready:true as const,total,lanes};
}
