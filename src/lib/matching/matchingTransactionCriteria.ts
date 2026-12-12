// V85.3 shadow candidate: explicit, versioned and scoped legal/process facts.
// Never derives structured facts from free text or previous offers. No writes.
// A verified source is still not an access boundary; caller must load it under RLS.
import {type Rule,type Fact} from './matchingCriteriaAssessment.js';
import {type Criterion} from './matchingCriteriaCatalog.js';
export const tenure=['volle_eigendom','erfpacht','opstal','anders'] as const;
export const monument=['geen_monument','gemeentelijk_monument','rijksmonument','provinciaal_monument'] as const;
export const permit=['niet_nodig','niet_aangevraagd','aangevraagd','geweigerd','verleend_niet_onherroepelijk','onherroepelijk','ingetrokken','vervallen'] as const;
export const buyMethods=['eigen_middelen','externe_financiering','combinatie'] as const;
export const reserve=['met','zonder'] as const;
export const dayBasis=['kalenderdagen','werkdagen'] as const;
export const startBasis=['vanaf_ontvangst_volledige_documentatie','vanaf_koopovereenkomst','vanaf_akkoord_hoofdlijnen'] as const;
type Scope={objectId:string;relationId:string;profileId:string|null;projectId:string|null;sourceRevision:string};
type Evidence<T>={value:T;confirmed:boolean;reference:string;recordedAt:string;validUntil?:string};
type Legal={
 objectId:string;projectId:string|null;sourceRevision:string;
 eigendom?:Evidence<typeof tenure[number]>;
 monument?:Evidence<typeof monument[number]>;
 erfpacht_afkoop?:Evidence<'niet_afgekocht'|'tijdelijk_afgekocht'|'eeuwigdurend_afgekocht'>;
 erfpacht_canon?:Evidence<number>;
 erfpacht_resterend?:Evidence<number>;
 vergunningstatus?:Evidence<typeof permit[number]>;
 planfunctie?:Evidence<string>;
};
type Timing={days:number;basis:typeof dayBasis[number];start:typeof startBasis[number]};
type Term<T>={importance:'hard'|'voorkeur';evidence:Evidence<T>};
type Seller={
 objectId:string;sourceRevision:string;
 financing?:Term<readonly typeof buyMethods[number][]>;
 reservation?:Term<readonly typeof reserve[number][]>;
 decision?:Term<Timing>;dueDiligence?:Term<Timing>;delivery?:Term<Timing>;
};
type Buyer={
 relationId:string;profileId:string|null;sourceRevision:string;
 // One explicitly stated feasible financing route, never inferred from wealth.
 financing?:Evidence<typeof buyMethods[number]>;
 reservation?:Evidence<typeof reserve[number]>;
 // Earliest feasible times on the SAME reference clock as the seller's limit.
 decision?:Evidence<Timing>;dueDiligence?:Evidence<Timing>;delivery?:Evidence<Timing>;
};
const nonblank=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=250&&v.trim()===v&&!v.includes('\0');
const timestamp=(v:unknown):number=>{
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(v))throw Error('invalid evidence timestamp');
 const n=Date.parse(v);if(!Number.isFinite(n))throw Error('invalid evidence timestamp');return n;
};
const within=(v:unknown,max:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=max;
function known<T>(e:Evidence<T>|undefined,asOf:number,valid:(v:T)=>boolean):e is Evidence<T>{
 if(!e)return false;
 if(typeof e.confirmed!=='boolean'||!nonblank(e.reference)||!valid(e.value))throw Error('invalid evidence');
 const recorded=timestamp(e.recordedAt),until=e.validUntil===undefined?Infinity:timestamp(e.validUntil);
 if(until<recorded)throw Error('invalid evidence validity');
 return e.confirmed&&recorded<=asOf&&asOf<until;
}
const oneOf=<T extends string>(list:readonly T[])=>(v:T)=>list.includes(v);
const timing=(v:Timing)=>!!v&&Number.isInteger(v.days)&&within(v.days,3650)&&dayBasis.includes(v.basis)&&startBasis.includes(v.start);
const sameClock=(a:Timing,b:Timing)=>a.basis===b.basis&&a.start===b.start;
export function projectTransactionCriteria(scope:Scope,legal:Legal,seller:Seller,buyer:Buyer,asOfISO:string){
 if(![scope.objectId,scope.relationId,scope.sourceRevision].every(nonblank)||
 (scope.profileId!==null&&!nonblank(scope.profileId))||(scope.projectId!==null&&!nonblank(scope.projectId))||
 legal.objectId!==scope.objectId||seller.objectId!==scope.objectId||buyer.relationId!==scope.relationId||
 buyer.profileId!==scope.profileId||[legal,seller,buyer].some(x=>x.sourceRevision!==scope.sourceRevision))
  throw Error('foreign or stale source');
 const asOf=timestamp(asOfISO),rules:Rule[]=[],facts:Fact[]=[],provenance:{id:Criterion;references:string[];reason:string}[]=[];
 const addLegal=<T extends string|number>(id:Criterion,e:Evidence<T>|undefined,valid:(v:T)=>boolean,unit?:string,applicable=true)=>{
  const verified=known(e,asOf,valid);
  const usable=verified&&applicable;
  facts.push({id,value:usable?e.value:null,confirmed:usable,...(unit?{unit}:{})});
  provenance.push({id,references:e?[e.reference]:[],reason:usable?'bevestigd':applicable?'onbevestigd_of_verlopen':'andere_projectscope'});
 };
 addLegal('eigendom',legal.eigendom,oneOf(tenure));
 addLegal('monument',legal.monument,oneOf(monument));
 const isLease=known(legal.eigendom,asOf,oneOf(tenure))&&legal.eigendom.value==='erfpacht';
 const noLease=known(legal.eigendom,asOf,oneOf(tenure))&&legal.eigendom.value==='volle_eigendom';
 const leaseTerms:[Criterion,Evidence<string|number>|undefined,(v:string|number)=>boolean,string?][]=[
  ['erfpacht_afkoop',legal.erfpacht_afkoop,v=>typeof v==='string'&&['niet_afgekocht','tijdelijk_afgekocht','eeuwigdurend_afgekocht'].includes(v)],
  ['erfpacht_canon',legal.erfpacht_canon,v=>within(v,1e9),'EUR/jaar'],
  ['erfpacht_resterend',legal.erfpacht_resterend,v=>within(v,1000),'jaar']
 ];
 for(const [id,e,valid,unit] of leaseTerms){
  // Zero canon is only a confirmed numeric zero, not inferred from afkoop.
  if(noLease){facts.push({id,value:null,confirmed:true,applicable:false});provenance.push({id,references:[legal.eigendom!.reference],reason:'bevestigd_volle_eigendom'});}
  else addLegal(id,e,valid,unit,isLease);
 }
 const sameProject=scope.projectId!==null&&scope.projectId===legal.projectId;
 addLegal('vergunningstatus',legal.vergunningstatus,oneOf(permit),undefined,sameProject);
 addLegal('planfunctie',legal.planfunctie,nonblank,undefined,sameProject);
 function process<T>(id:Criterion,term:Term<T>|undefined,capability:Evidence<string|number|Timing>|undefined,
  validTerm:(v:T)=>boolean,validCapability:(v:string|number|Timing)=>boolean,
  condition:(v:T)=>Rule['condition'],compare:(v:string|number|Timing,t:T)=>{value:string|number|null;unit?:string;reason:string}){
  if(!term)return;
  if(!['hard','voorkeur'].includes(term.importance))throw Error('invalid term importance');
  const required=known(term.evidence,asOf,validTerm);
  const provided=known(capability,asOf,validCapability);
  rules.push({id,importance:term.importance,confirmed:required,condition:condition(term.evidence.value)});
  const comparison=required&&provided?compare(capability.value,term.evidence.value):{value:null,reason:'voorwaarde_of_mogelijkheid_onbevestigd'};
  facts.push({id,value:comparison.value,confirmed:comparison.value!==null,...(comparison.unit?{unit:comparison.unit}:{})});
  provenance.push({id,references:[term.evidence.reference,...(capability?[capability.reference]:[])],reason:comparison.reason});
 }
 const validList=<T extends string>(allowed:readonly T[])=>(v:readonly T[])=>Array.isArray(v)&&v.length>0&&new Set(v).size===v.length&&v.every(x=>allowed.includes(x));
 process('financieringswijze',seller.financing,buyer.financing,validList(buyMethods),v=>typeof v==='string'&&(buyMethods as readonly string[]).includes(v),
  v=>({kind:'choice',accepted:v}),v=>({value:v as string,reason:'bevestigde_financieringsroute'}));
 process('financieringsvoorbehoud',seller.reservation,buyer.reservation,validList(reserve),v=>typeof v==='string'&&(reserve as readonly string[]).includes(v),
  v=>({kind:'choice',accepted:v}),v=>({value:v as string,reason:'bevestigd_voorbehoud'}));
 const timingTerms:[Criterion,Term<Timing>|undefined,Evidence<Timing>|undefined][]=[
  ['besluit_dagen',seller.decision,buyer.decision],['dd_dagen',seller.dueDiligence,buyer.dueDiligence],['levering_dagen',seller.delivery,buyer.delivery]
 ];
 for(const [id,term,capability] of timingTerms){
  process(id,term,capability,timing,v=>typeof v==='object'&&timing(v),
   v=>({kind:'number',max:v.days,unit:'dagen'}),
   (v,t)=>sameClock(v as Timing,t)?{value:(v as Timing).days,unit:'dagen',reason:'zelfde_tijdsgrondslag'}:{value:null,reason:'verschillende_tijdsgrondslag'});
 }
 return {scope:{...scope},asOf:asOfISO,rules,facts,provenance,readOnly:true as const};
}
