// V85.7B: scoped edit preview, not persistence or permission enforcement.
// The trusted caller supplies the authorized snapshot, editable buyer-rule
// allowlist, actor, time and fresh request ID. Never accept these from a client.
import {previewMatching,selectMatchingSettings,type Exception,type CommercialJudgment} from './matchingPolicy';
import {assessCriteria,type Rule} from './matchingCriteriaAssessment';
import {isCriterion,type Criterion} from './matchingCriteriaCatalog';
type Input=Parameters<typeof previewMatching>[0];
type Scope=Input['scope'];
type Expected={scope:Scope;policyRevision:string;settingsRevision:string;editRevision:string};
type Change=
 |{kind:'profile';criterion:Criterion;replacement:Omit<Rule,'confirmed'>&{confirmed?:boolean};confirmedByParty?:boolean;reason?:string;reference?:string}
 |{kind:'exception';criterion:Criterion;replacement:Omit<Rule,'confirmed'>&{confirmed?:boolean};confirmedByParty?:boolean;reason?:string;reference?:string;validUntil?:string}
 |{kind:'revise_exception';criterion:Criterion;exceptionId:string;replacement:Omit<Rule,'confirmed'>&{confirmed?:boolean}}
 |{kind:'withdraw_exception';criterion:Criterion;exceptionId:string}
 |{kind:'commercial';priority:CommercialJudgment['priority'];reason?:string};
export type EditRequest={expected:Expected;change:Change};
export type AuthorizedEditSnapshot={input:Input;editRevision:string;editableBuyerCriteria:readonly Criterion[]};
type Context={actorId:string;requestId:string;asOf:string};
const protectedIds=new Set<Criterion>(['financieringswijze','financieringsvoorbehoud','besluit_dagen','dd_dagen','levering_dagen']);
const text=(v:unknown,max=1000):v is string=>typeof v==='string'&&v.length>0&&v.length<=max&&v.trim()===v&&!v.includes('\0');
const sameScope=(a:Scope,b:Scope)=>a.objectId===b.objectId&&a.relationId===b.relationId&&a.profileId===b.profileId&&a.sourceRevision===b.sourceRevision;
function keys(o:unknown,required:readonly string[],optional:readonly string[]=[]){
 if(!o||typeof o!=='object'||Array.isArray(o)||required.some(k=>!Object.prototype.hasOwnProperty.call(o,k))||
 Object.keys(o).some(k=>!required.includes(k)&&!optional.includes(k)))throw Error('invalid request fields');
}
function ruleShape(rule:Omit<Rule,'confirmed'>&{confirmed?:boolean}){
 keys(rule,['id','importance'],['condition','confirmed']);
 if(!isCriterion(rule.id)||!['hard','voorkeur','geen_voorkeur'].includes(rule.importance)||(rule.confirmed!==undefined&&rule.confirmed!==true))throw Error('invalid replacement');
 if(rule.condition){
  if(rule.condition.kind==='choice')keys(rule.condition,['kind','accepted']);
  else if(rule.condition.kind==='number')keys(rule.condition,['kind','unit'],['min','max']);
  else throw Error('invalid condition');
 }
}
// Existing manually recorded numeric exceptions may be revised or withdrawn.
// Party-confirmed/imported and time-limited exceptions retain their evidence
// semantics and are not editable by this narrow direct editor.
export function editableObjectRanges(snapshot:AuthorizedEditSnapshot) {
 const {input,editableBuyerCriteria}=snapshot;
 return input.rules.filter(r=>editableBuyerCriteria.includes(r.id)&&!protectedIds.has(r.id)&&
  !input.protectedCriteria?.includes(r.id)&&r.confirmed&&(r.importance==='hard'||r.importance==='voorkeur')&&r.condition?.kind==='number')
  .flatMap(r=>{
   if(r.condition?.kind!=='number')return [];
   const e=input.exceptions.find(e=>e.criterion===r.id);
   if(e&&(e.recordedManually!==true||e.validUntil!==undefined||e.recordedAt>input.asOf||
      e.replacement.condition?.kind!=='number'||e.replacement.condition.unit!==r.condition.unit||
      e.replacement.importance!==r.importance))return [];
   const v=e?.replacement.condition??r.condition;
   if(v.kind!=='number')return [];
   return [{id:r.id,importance:r.importance,unit:v.unit,min:v.min??null,max:v.max??null,
    ...(e?{exceptionId:e.id,baselineMin:r.condition.min??null,baselineMax:r.condition.max??null}:{})}];
  });
}
export function previewMatchingEdit(snapshot:AuthorizedEditSnapshot,request:EditRequest,context:Context){
 keys(request,['expected','change']);keys(request.expected,['scope','policyRevision','settingsRevision','editRevision']);
 keys(request.expected.scope,['objectId','relationId','profileId','sourceRevision']);
 const {input,editRevision,editableBuyerCriteria}=snapshot;
 const {expected,change}=request;
 const selected=selectMatchingSettings(input.policy,input.strategy);
 if(!text(editRevision,250)||!sameScope(input.scope,expected.scope)||expected.policyRevision!==input.policy.revision||
 expected.settingsRevision!==selected.settings.revision||expected.editRevision!==editRevision)throw Error('stale or foreign edit');
 if(!text(context.actorId,250)||!text(context.requestId,250)||!text(context.asOf,40))throw Error('invalid trusted context');
 if(editableBuyerCriteria.some(id=>!isCriterion(id))||new Set(editableBuyerCriteria).size!==editableBuyerCriteria.length)throw Error('invalid editable criteria');
 const current:Input=structuredClone({...input,asOf:context.asOf});
 const before=previewMatching(current);
 const proposed:Input=structuredClone(current);
 let requiresProfileEditor=false;
 if(change.kind==='commercial'){
  keys(change,['kind','priority'],['reason']);
  if(!['hoog','normaal','laag','niet_benaderen'].includes(change.priority)||(change.reason!==undefined&&!text(change.reason)))throw Error('invalid judgment');
  proposed.judgment={scope:{...input.scope},priority:change.priority,...(change.reason===undefined?{}:{reason:change.reason}),actorId:context.actorId,recordedAt:context.asOf};
 }else if(change.kind==='revise_exception'||change.kind==='withdraw_exception'){
  keys(change,['kind','criterion','exceptionId',...(change.kind==='revise_exception'?['replacement']:[])]);
  const range=editableObjectRanges({...snapshot,input:current}).find(r=>r.id===change.criterion);
  if(!range?.exceptionId||range.exceptionId!==change.exceptionId||!text(change.exceptionId,250))throw Error('exception is not editable or changed');
  if(change.kind==='withdraw_exception'){
   proposed.exceptions=proposed.exceptions.filter(e=>e.id!==change.exceptionId);
  }else{
   ruleShape(change.replacement);
   const v=change.replacement.condition;
   if(change.replacement.id!==range.id||change.replacement.importance!==range.importance||v?.kind!=='number'||v.unit!==range.unit||
      (v.min??null)===range.min&&(v.max??null)===range.max)throw Error('invalid or unchanged replacement');
   const replacement:Rule={...structuredClone(change.replacement),confirmed:true};
   assessCriteria(selected.settings,[replacement],[]);
   if(proposed.exceptions.some(e=>e.id===context.requestId))throw Error('duplicate exception id');
   const e:Exception={id:context.requestId,scope:{...input.scope},policyRevision:input.policy.revision,settingsRevision:selected.settings.revision,
    criterion:change.criterion,replacement,recordedManually:true,actorId:context.actorId,recordedAt:context.asOf};
   proposed.exceptions=proposed.exceptions.map(old=>old.id===change.exceptionId?e:old);
  }
 }else if(change.kind==='profile'||change.kind==='exception'){
  keys(change,['kind','criterion','replacement'],['confirmedByParty','reason','reference',...(change.kind==='exception'?['validUntil']:[])]);
  if(!isCriterion(change.criterion)||!editableBuyerCriteria.includes(change.criterion)||protectedIds.has(change.criterion)||
   input.protectedCriteria?.includes(change.criterion)||!input.rules.some(r=>r.id===change.criterion))throw Error('criterion is not editable');
  if((change.confirmedByParty!==undefined&&typeof change.confirmedByParty!=='boolean')||(change.reason!==undefined&&!text(change.reason))||(change.reference!==undefined&&!text(change.reference)))throw Error('invalid evidence');
  if(change.confirmedByParty!==undefined&&(!text(change.reason)||!text(change.reference)))throw Error('invalid legacy evidence');
  ruleShape(change.replacement);
  if(change.replacement.id!==change.criterion)throw Error('criterion mismatch');
  const replacement:Rule={...structuredClone(change.replacement),confirmed:true};
  assessCriteria(selected.settings,[replacement],[]);
  if(change.kind==='profile'){
   if(change.confirmedByParty===false)throw Error('unapproved imported profile data');
   if(input.scope.profileId===null)throw Error('select an explicit search profile');
   // Do not silently carry existing exceptions to a new source revision.
   if(input.exceptions.some(e=>e.criterion===change.criterion))throw Error('review existing object exception first');
   proposed.rules=proposed.rules.map(r=>r.id===change.criterion?structuredClone(replacement):r);
   requiresProfileEditor=true;
  }else{
   if(input.exceptions.some(e=>e.criterion===change.criterion||e.id===context.requestId))throw Error('review existing exception first');
   const e:Exception={id:context.requestId,scope:{...input.scope},policyRevision:input.policy.revision,settingsRevision:selected.settings.revision,
    criterion:change.criterion,replacement:structuredClone(replacement),...(change.confirmedByParty===undefined?{recordedManually:true as const}:{confirmedByParty:change.confirmedByParty}),
    ...(change.reason===undefined?{}:{reason:change.reason}),...(change.reference===undefined?{}:{reference:change.reference}),actorId:context.actorId,recordedAt:context.asOf,...(change.validUntil===undefined?{}:{validUntil:change.validUntil})};
   proposed.exceptions=[...proposed.exceptions,e];
  }
 }else throw Error('invalid edit kind');
 const after=previewMatching(proposed);
 const next=new Map(after.effective.details.map(d=>[d.id,d]));
 const changedCriteria=before.effective.details.flatMap(d=>{
  const n=next.get(d.id);
  return n&&(d.status!==n.status||d.importance!==n.importance||d.scoring!==n.scoring)?
   [{id:d.id,before:d.status,after:n.status,beforeImportance:d.importance,afterImportance:n.importance}]:[];
 });
 return {version:'v85-edit-preview-v1' as const,kind:change.kind,scope:{...input.scope},editRevision,
  before,after,changedCriteria,requiresProfileEditor,
  requiresExceptionReviewAfterProfileSave:requiresProfileEditor&&input.exceptions.length>0,
  persisted:false as const,readOnly:true as const};
}
