// V85.1 isolated policy candidate. Inputs must later come from verified
// authorized CRM projections; this module is NOT a write or access boundary.
import {criteria,families,isCriterion,type Criterion,type Family} from './matchingCriteriaCatalog.js';
export type Rule = {id:Criterion;importance:'hard'|'voorkeur'|'geen_voorkeur'|'onbekend';confirmed:boolean;
 condition?:{kind:'choice';accepted:readonly string[]}|{kind:'number';min?:number;max?:number;unit:string}};
export type Fact={id:Criterion;confirmed:boolean;value:string|number|null;unit?:string;applicable?:boolean};
export type Settings={revision:string;weights:Readonly<Record<Family,number>>;preferencePenalty:number;minAssessedFamilies:number;disabled?:readonly Criterion[]};
type Status='passend'|'afwijkend'|'onbekend'|'niet_van_toepassing';
type Result={id:Criterion;family:Family;importance:Rule['importance'];status:Status;reason:string;scoring:boolean};
const finite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);
const code=(x:unknown):x is string=>typeof x==='string'&&x.length>0&&x.length<=200&&x.trim()===x&&!x.includes('\0');
function validate(settings:Settings,rules:readonly Rule[],facts:readonly Fact[]){
 if(!code(settings.revision)||Object.keys(settings.weights).length!==families.length||
  families.some(f=>!finite(settings.weights[f])||settings.weights[f]<0||settings.weights[f]>100)||
  !families.some(f=>settings.weights[f]>0)||!finite(settings.preferencePenalty)||settings.preferencePenalty<0||settings.preferencePenalty>1||
  !Number.isInteger(settings.minAssessedFamilies)||settings.minAssessedFamilies<2||settings.minAssessedFamilies>families.length||
  (settings.disabled??[]).some(x=>!isCriterion(x))||rules.length>Object.keys(criteria).length||facts.length>Object.keys(criteria).length||
  new Set(rules.map(r=>r.id)).size!==rules.length||new Set(facts.map(f=>f.id)).size!==facts.length)throw Error('invalid assessment inputs');
 for(const r of rules){
  if(!isCriterion(r.id)||!['hard','voorkeur','geen_voorkeur','onbekend'].includes(r.importance)||typeof r.confirmed!=='boolean')throw Error('invalid rule');
  if(r.id.endsWith('_doel')&&r.importance==='hard')throw Error('yield target cannot be a hard requirement');
  const c=r.condition,d=criteria[r.id];
  if(!c){
   if(r.importance==='hard'||r.importance==='voorkeur')throw Error('missing condition');
   continue;
  }
  if(r.importance==='geen_voorkeur'||r.importance==='onbekend'||c.kind!==d.kind)throw Error('unexpected condition');
  if(c.kind==='choice'){
   if(!Array.isArray(c.accepted)||c.accepted.length===0||c.accepted.length>200||!c.accepted.every(code)||new Set(c.accepted).size!==c.accepted.length)throw Error('invalid choice');
  }else{
   if(!('unit' in d)||c.unit!==d.unit||(c.min===undefined&&c.max===undefined)||
    (c.min!==undefined&&!finite(c.min))||(c.max!==undefined&&!finite(c.max))||
    (c.min!==undefined&&c.max!==undefined&&c.min>c.max))throw Error('invalid range');
  }
 }
 for(const f of facts){
  if(!isCriterion(f.id)||typeof f.confirmed!=='boolean'||(f.applicable!==undefined&&typeof f.applicable!=='boolean')||
  (f.applicable===false&&(!f.confirmed||f.value!==null)))throw Error('invalid fact');
  const d=criteria[f.id];
  if(f.value!==null&&(d.kind==='number'?(!finite(f.value)||!('unit' in d)||f.unit!==d.unit):(!code(f.value)||f.unit!==undefined)))throw Error('invalid fact value');
 }
}
export function assessCriteria(settings:Settings,rules:readonly Rule[],facts:readonly Fact[]){
 validate(settings,rules,facts);
 const disabled=new Set(settings.disabled??[]);
 const byId=new Map(facts.map(f=>[f.id,f]));
 const details:Result[]=rules.map(r=>{
  const family=criteria[r.id].family;
  const scoring=!disabled.has(r.id)&&settings.weights[family]>0;
  const result=(status:Status,reason:string):Result=>({id:r.id,family,importance:r.importance,status,reason,scoring});
  if(r.importance==='geen_voorkeur')return result('niet_van_toepassing','geen_voorkeur');
  if(r.importance==='onbekend'||!r.confirmed)return result('onbekend','criterium_onbevestigd');
  const f=byId.get(r.id),c=r.condition!;
  if(f?.confirmed&&f.applicable===false)return result('niet_van_toepassing','bevestigd_niet_van_toepassing');
  if(!f||!f.confirmed||f.value===null)return result('onbekend','object_of_partijgegeven_onbevestigd');
  const passes=c.kind==='choice'?c.accepted.includes(f.value as string):
    (c.min===undefined||(f.value as number)>=c.min)&&(c.max===undefined||(f.value as number)<=c.max);
  return result(passes?'passend':'afwijkend',passes?'voldoet':'wijkt_af');
 });
 // A family contributes at most one weight. A confirmed hard mismatch is
 // always visible, even when other criteria in the same family match.
 const hardConflicts=details.filter(d=>d.importance==='hard'&&d.status==='afwijkend').map(d=>d.id);
 const preferenceConflicts=details.filter(d=>d.importance==='voorkeur'&&d.status==='afwijkend').map(d=>d.id);
 const groups=families.flatMap(family=>{
  const relevant=details.filter(d=>d.family===family&&d.scoring&&d.status!=='niet_van_toepassing');
  if(!relevant.length)return [];
  const assessed=relevant.filter(d=>d.status==='passend'||d.status==='afwijkend');
  const hardConflict=assessed.some(d=>d.importance==='hard'&&d.status==='afwijkend');
  const softConflict=assessed.some(d=>d.importance==='voorkeur'&&d.status==='afwijkend');
  const value=assessed.length===0?null:hardConflict?0:softConflict?1-settings.preferencePenalty:1;
  return [{family,weight:settings.weights[family],value,assessed:assessed.length,relevant:relevant.length}];
 });
 const known=groups.filter(g=>g.value!==null);
 const denominator=known.reduce((sum,g)=>sum+g.weight,0);
 const score=known.length>=settings.minAssessedFamilies&&denominator>0?
   Math.round(100*known.reduce((sum,g)=>sum+g.weight*g.value!,0)/denominator):null;
 return {revision:settings.revision,score,assessedFamilies:known.length,relevantFamilies:groups.length,
  completeFamilies:groups.filter(g=>g.assessed===g.relevant).length,
  assessedCriteria:details.filter(d=>d.scoring&&(d.status==='passend'||d.status==='afwijkend')).length,
  relevantCriteria:details.filter(d=>d.scoring&&d.status!=='niet_van_toepassing').length,
  hardConflicts,preferenceConflicts,details,groups,readOnly:true as const};
}
