// V85.4: read-only policy selection and object-specific assessment preview.
// No storage, mutation authorization, or automatic commercial action.
// Input revisions and author identity must be established by a trusted server.
import {assessCriteria,type Rule,type Fact,type Settings} from './matchingCriteriaAssessment';
import {families,isCriterion,type Criterion,type Family} from './matchingCriteriaCatalog';
export const strategies=['residentieel','commercieel','ontwikkeling'] as const;
export type Strategy=typeof strategies[number];
export type Policy={revision:string;general:Settings;byStrategy:Partial<Record<Strategy,Settings>>};
const validText=(s:unknown,max=250):s is string=>typeof s==='string'&&s.length>0&&s.length<=max&&s.trim()===s&&!s.includes('\0');
function checkText(s:unknown,max=250){if(!validText(s,max))throw Error('invalid text');}
const cloneSettings=(s:Settings):Settings=>({...s,weights:{...s.weights},disabled:[...(s.disabled??[])]});
function validatePolicy(p:Policy){
 checkText(p.revision);
 if(!p.byStrategy||Object.keys(p.byStrategy).some(k=>!strategies.includes(k as Strategy)))throw Error('invalid strategy');
 for(const s of [p.general,...Object.values(p.byStrategy)]){
  if(!s||!validText(s.revision)||Object.keys(s.weights).some(k=>!families.includes(k as Family)))throw Error('invalid policy');
  if(new Set(s.disabled??[]).size!==(s.disabled??[]).length)throw Error('duplicate disabled criterion');
  assessCriteria(s,[],[]);
 }
}
export function selectMatchingSettings(policy:Policy,strategy:Strategy|null){
 validatePolicy(policy);
 if(strategy!==null&&!strategies.includes(strategy))throw Error('unknown strategy');
 const specific=strategy===null?undefined:policy.byStrategy[strategy];
 return {policyRevision:policy.revision,selectedStrategy:specific?strategy:null,settings:cloneSettings(specific??policy.general)};
}
type Scope={objectId:string;relationId:string;profileId:string|null;sourceRevision:string};
export type Exception={
 id:string;scope:Scope;policyRevision:string;settingsRevision:string;criterion:Criterion;
 replacement:Rule;confirmedByParty?:boolean;recordedManually?:true;reason?:string;reference?:string;actorId:string;
 recordedAt:string;validUntil?:string;
};
export type CommercialJudgment={scope:Scope;priority:'hoog'|'normaal'|'laag'|'niet_benaderen';
 reason?:string;actorId:string;recordedAt:string};
const time=(s:string)=>{
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(s))throw Error('invalid UTC timestamp');
 const n=Date.parse(s);if(!Number.isFinite(n)||new Date(n).toISOString()!==s)throw Error('invalid UTC timestamp');
 return n;
};
function validateScope(s:Scope){
 [s.objectId,s.relationId,s.sourceRevision].forEach(x=>checkText(x));
 if(s.profileId!==null)checkText(s.profileId);
}
const sameScope=(a:Scope,b:Scope)=>a.objectId===b.objectId&&a.relationId===b.relationId&&a.profileId===b.profileId&&a.sourceRevision===b.sourceRevision;
// Seller conditions must not be waived by changing a buyer preference.
// Additional protected criteria can be supplied by the trusted source.
const protectedIds=new Set<Criterion>(['financieringswijze','financieringsvoorbehoud','besluit_dagen','dd_dagen','levering_dagen']);
const cloneRule=(r:Rule):Rule=>({...r,condition:r.condition?.kind==='choice'?{kind:'choice',accepted:[...r.condition.accepted]}:r.condition?{...r.condition}:undefined});
export function previewMatching(input:{
 scope:Scope;strategy:Strategy|null;policy:Policy;rules:readonly Rule[];facts:readonly Fact[];
 exceptions:readonly Exception[];protectedCriteria?:readonly Criterion[];
 judgment?:CommercialJudgment;asOf:string;
}){
 const {scope,policy,rules,facts}=input;
 validateScope(scope);
 const now=time(input.asOf),selected=selectMatchingSettings(policy,input.strategy);
 const {settings}=selected;
 const baseline=assessCriteria(settings,rules,facts);
 const byId=new Map(rules.map(r=>[r.id,cloneRule(r)]));
 const protectedAll=new Set([...protectedIds,...(input.protectedCriteria??[])]);
 if([...protectedAll].some(x=>!isCriterion(x)))throw Error('invalid protected criteria');
 if(input.exceptions.length>byId.size||new Set(input.exceptions.map(e=>e.criterion)).size!==input.exceptions.length||
 new Set(input.exceptions.map(e=>e.id)).size!==input.exceptions.length)throw Error('duplicate exceptions');
 const applied:Exception[]=[],inactive:{id:string;reason:'unconfirmed'|'expired'|'future'}[]=[];
 for(const e of input.exceptions){
  [e.id,e.actorId].forEach(x=>checkText(x,1000));
  if(e.reason!==undefined)checkText(e.reason,1000);
  if(e.reference!==undefined)checkText(e.reference,1000);
  if(e.recordedManually===true&&e.confirmedByParty!==undefined)throw Error('ambiguous exception origin');
  if(e.recordedManually!==undefined&&e.recordedManually!==true)throw Error('invalid exception origin');
  if(e.recordedManually!==true){checkText(e.reason,1000);checkText(e.reference,1000);}
  validateScope(e.scope);
  if(!sameScope(e.scope,scope)||e.policyRevision!==policy.revision||e.settingsRevision!==settings.revision)throw Error('stale or foreign exception');
  if(!isCriterion(e.criterion)||!byId.has(e.criterion)||protectedAll.has(e.criterion)||e.replacement.id!==e.criterion)throw Error('protected or invalid exception');
  if((e.recordedManually!==true&&typeof e.confirmedByParty!=='boolean')||!e.replacement.confirmed||!['hard','voorkeur','geen_voorkeur'].includes(e.replacement.importance))throw Error('invalid exception evidence');
  // Validate replacement even if not yet active. No facts are changed.
  assessCriteria(settings,[e.replacement],[]);
  const start=time(e.recordedAt),end=e.validUntil===undefined?Infinity:time(e.validUntil);
  if(end<=start)throw Error('invalid validity');
  const usable=e.recordedManually===true||e.confirmedByParty===true;
  if(!usable||start>now||end<=now){
   inactive.push({id:e.id,reason:!usable?'unconfirmed':start>now?'future':'expired'});continue;
  }
  byId.set(e.criterion,cloneRule(e.replacement));
  applied.push({...e,scope:{...e.scope},replacement:cloneRule(e.replacement)});
 }
 const effective=assessCriteria(settings,[...byId.values()],facts);
 let judgment:CommercialJudgment|null=null;
 if(input.judgment){
  const j=input.judgment;validateScope(j.scope);
  if(!sameScope(j.scope,scope)||!['hoog','normaal','laag','niet_benaderen'].includes(j.priority)||time(j.recordedAt)>now)throw Error('invalid commercial judgment');
  if(j.reason!==undefined)checkText(j.reason,1000);checkText(j.actorId);
  judgment={...j,scope:{...j.scope}};
 }
 return {scope:{...scope},asOf:input.asOf,policyRevision:policy.revision,settingsRevision:settings.revision,
 selectedStrategy:selected.selectedStrategy,baseline,effective,applied,inactive,judgment,readOnly:true as const};
}
