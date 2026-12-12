// V85.8C: reuse structured CRM yield rows. No new calculation policy for R2.
// A trusted context supplies confirmation and comparable calculation bases.
// No inference from free text, historical yields, or buyer role.
import type {Rule,Fact} from './matchingCriteriaAssessment.js';
import type {Criterion} from './matchingCriteriaCatalog.js';
type Scope={objectId:string;relationId:string;profileId:string|null;sourceRevision:string};
export type FinancialStrategy='belegging'|'ontwikkeling'|'transformatie'|'handel';
type Metric='bar'|'nar'|'factor'|'gdv_marge';
const targetId={bar:'bar_doel',nar:'nar_doel',factor:'factor_doel',gdv_marge:'gdv_marge_doel'} as const;
type YieldRow={id:string;relatieId:string;zoekprofielId:string|null;strategie:string;methode:string;percentage:number;criteriumType:string;methodeBevestigd:boolean;status:string};
type Basis='bruto_huidige_jaarhuur_vraagprijs'|'netto_huidig_exploitatie_resultaat_vraagprijs'|'projectwinst_gdv';
const bases:Record<Metric,Basis>={bar:'bruto_huidige_jaarhuur_vraagprijs',factor:'bruto_huidige_jaarhuur_vraagprijs',nar:'netto_huidig_exploitatie_resultaat_vraagprijs',gdv_marge:'projectwinst_gdv'};
const strategies=['belegging','ontwikkeling','transformatie','handel'] as const;
type Confirmation={criterionId:string;importance:'hard'|'voorkeur';confirmed:boolean;basis:Basis;reference:string};
type VerifiedNumber={value:number;confirmed:boolean;basis:Basis;reference:string;projectId?:string};
export type FinancialContext={scope:Scope;strategy:FinancialStrategy;
 confirmations:readonly Confirmation[];
 grossIncomeConfirmed?:boolean;grossIncomeReference?:string;
 nar?:VerifiedNumber;gdv?:VerifiedNumber;projectId?:string;
 strategyPreference?:{accepted:readonly FinancialStrategy[];importance:'hard'|'voorkeur';confirmed:boolean;reference:string};
 objectStrategy?:{value:FinancialStrategy;confirmed:boolean;reference:string};
};
const code=(x:unknown):x is string=>typeof x==='string'&&x.length>0&&x.length<=250&&x.trim()===x&&!x.includes('\0');
const finite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);
const importance=(x:unknown)=>x==='hard'||x==='voorkeur';
const same=(a:Scope,b:Scope)=>a.objectId===b.objectId&&a.relationId===b.relationId&&a.profileId===b.profileId&&a.sourceRevision===b.sourceRevision;
const isMetric=(s:string):s is Metric=>Object.prototype.hasOwnProperty.call(bases,s);
export function projectFinancialSource(scope:Scope,object:{id:string;vraagprijs?:number|null;huurinkomsten?:number|null},rows:readonly YieldRow[],ctx:FinancialContext){
 if(!same(scope,ctx.scope)||object.id!==scope.objectId||!strategies.includes(ctx.strategy)||!code(scope.sourceRevision))throw Error('foreign financial source');
 if(rows.length>1000||new Set(rows.map(r=>r.id)).size!==rows.length||rows.some(r=>r.relatieId!==scope.relationId||!code(r.id)))throw Error('invalid financial rows');
 if(ctx.confirmations.length>1000||new Set(ctx.confirmations.map(c=>c.criterionId)).size!==ctx.confirmations.length||
 ctx.confirmations.some(c=>!rows.some(r=>r.id===c.criterionId&&r.zoekprofielId===scope.profileId&&r.strategie===ctx.strategy&&r.status==='actief')||!importance(c.importance)||typeof c.confirmed!=='boolean'||!code(c.reference)||!Object.values(bases).includes(c.basis)))throw Error('invalid financial confirmations');
 if(ctx.grossIncomeConfirmed!==undefined&&typeof ctx.grossIncomeConfirmed!=='boolean')throw Error('invalid gross confirmation');
 if(ctx.grossIncomeConfirmed&&!code(ctx.grossIncomeReference))throw Error('missing gross income reference');
 const rules:Rule[]=[],facts:Fact[]=[],unmapped:{id:Criterion;reason:string}[]=[];
 const financialDiagnostics:{rowId:string;method:string;reason:string}[]=[];
 const relevant=rows.filter(r=>r.status==='actief'&&r.zoekprofielId===scope.profileId&&r.strategie===ctx.strategy);
 const gross=ctx.grossIncomeConfirmed===true&&finite(object.vraagprijs)&&object.vraagprijs>0&&finite(object.huurinkomsten)&&object.huurinkomsten>=0;
 function metricValue(m:Metric):number|null{
  if(m==='bar')return gross?object.huurinkomsten!/object.vraagprijs!*100:null;
  if(m==='factor')return gross&&object.huurinkomsten!>0?object.vraagprijs!/object.huurinkomsten!:null;
  const e=m==='nar'?ctx.nar:ctx.gdv;
  if(!e)return null;
  if(!finite(e.value)||typeof e.confirmed!=='boolean'||!code(e.reference))throw Error('invalid financial evidence');
  if(!e.confirmed||e.basis!==bases[m])return null;
  if(m==='gdv_marge'&&(!code(ctx.projectId)||ctx.projectId!==e.projectId))return null;
  return e.value;
 }
 for(const r of relevant){
  if(['historisch','gemiddeld'].includes(r.criteriumType))continue;
  if(!isMetric(r.methode)){financialDiagnostics.push({rowId:r.id,method:r.methode,reason:'methode_niet_ondersteund'});continue;}
 }
 for(const m of Object.keys(bases) as Metric[]){
  const group=relevant.filter(r=>r.methode===m&&['minimum','maximum'].includes(r.criteriumType));
  if(!group.length)continue;
  const rightStrategy=m==='gdv_marge'?['ontwikkeling','transformatie'].includes(ctx.strategy):ctx.strategy==='belegging';
  if(!rightStrategy){unmapped.push({id:m,reason:'methode_niet_passend_bij_strategie'});continue;}
  if(group.length!==1){unmapped.push({id:m,reason:'meerdere_grenzen_niet_eenduidig'});rules.push({id:m,importance:'onbekend',confirmed:false});continue;}
  const r=group[0],confirmation=ctx.confirmations.find(c=>c.criterionId===r.id);
  if(!finite(r.percentage)||r.percentage<0||r.percentage>1000||(m==='factor'&&(r.percentage<=0||r.criteriumType!=='maximum'))||(m!=='factor'&&r.criteriumType!=='minimum')){
   unmapped.push({id:m,reason:'ongeldige_rendementsgrens'});rules.push({id:m,importance:'onbekend',confirmed:false});continue;
  }
  const unit=m==='factor'?'x':'%';
  const confirmed=confirmation?.confirmed===true&&r.methodeBevestigd===true&&confirmation.basis===bases[m];
  rules.push(confirmed?{id:m,importance:confirmation!.importance,confirmed:true,condition:{kind:'number',unit,...(r.criteriumType==='minimum'?{min:r.percentage}:{max:r.percentage})}}:{id:m,importance:'onbekend',confirmed:false});
  const v=metricValue(m),value=finite(v)?v:null;
  facts.push({id:m,value,unit,confirmed:value!==null});
 }
 // Targets are separate soft preferences, never replacements of minimum
 // yield or maximum factor. Unconfirmed targets do not affect the score.
 for(const m of Object.keys(bases) as Metric[]){
  const group=relevant.filter(r=>r.methode===m&&r.criteriumType==='doel');
  if(!group.length)continue;
  const id=targetId[m],rightStrategy=m==='gdv_marge'?['ontwikkeling','transformatie'].includes(ctx.strategy):ctx.strategy==='belegging';
  if(!rightStrategy){unmapped.push({id,reason:'methode_niet_passend_bij_strategie'});continue;}
  if(group.length!==1){unmapped.push({id,reason:'meerdere_streefwaarden_niet_eenduidig'});rules.push({id,importance:'onbekend',confirmed:false});continue;}
  const r=group[0],confirmation=ctx.confirmations.find(c=>c.criterionId===r.id);
  if(!finite(r.percentage)||r.percentage<0||r.percentage>1000||(m==='factor'&&r.percentage<=0)){
   unmapped.push({id,reason:'ongeldige_streefwaarde'});rules.push({id,importance:'onbekend',confirmed:false});continue;
  }
  const unit=m==='factor'?'x':'%';
  const confirmed=confirmation?.confirmed===true&&r.methodeBevestigd===true&&confirmation.basis===bases[m];
  // Even a legacy confirmation marked 'hard' is a soft target here.
  rules.push(confirmed?{id,importance:'voorkeur',confirmed:true,condition:{kind:'number',unit,...(m==='factor'?{max:r.percentage}:{min:r.percentage})}}:{id,importance:'onbekend',confirmed:false});
  const v=metricValue(m),value=finite(v)?v:null;
  facts.push({id,value,unit,confirmed:value!==null});
 }
 if(ctx.strategyPreference){
  const p=ctx.strategyPreference;
  if(!Array.isArray(p.accepted)||!p.accepted.length||new Set(p.accepted).size!==p.accepted.length||!p.accepted.every(v=>strategies.includes(v))||!importance(p.importance)||typeof p.confirmed!=='boolean'||!code(p.reference))throw Error('invalid strategy preference');
  rules.push(p.confirmed?{id:'investeringsstrategie',importance:p.importance,confirmed:true,condition:{kind:'choice',accepted:p.accepted}}:{id:'investeringsstrategie',importance:'onbekend',confirmed:false});
  const o=ctx.objectStrategy;
  if(o&&(!strategies.includes(o.value)||typeof o.confirmed!=='boolean'||!code(o.reference)))throw Error('invalid strategy evidence');
  facts.push({id:'investeringsstrategie',value:o?.confirmed?o.value:null,confirmed:o?.confirmed===true});
 }
 return {rules,facts,unmapped,financialDiagnostics};
}
