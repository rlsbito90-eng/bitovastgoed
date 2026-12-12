// V85.9A: versioned settings draft and comparison, no live activation.
import {families,criteria,isCriterion,type Family,type Criterion} from './matchingCriteriaCatalog.js';
import {assessCriteria,type Settings,type Rule,type Fact} from './matchingCriteriaAssessment.js';
import {selectMatchingSettings,type Policy,type Strategy,strategies} from './matchingPolicy.js';
export type SettingsDraft={expectedPolicyRevision:string;target:Strategy|null;weights:Record<Family,number>;disabled:readonly Criterion[];preferencePenalty:number;minAssessedFamilies:number};
type Sample={id:string;strategy:Strategy|null;rules:readonly Rule[];facts:readonly Fact[];hasExceptions:boolean};
const valid=(s:unknown):s is string=>typeof s==='string'&&s.length>0&&s.length<=200&&s.trim()===s&&!s.includes('\0');
const exact=(value:unknown,keys:readonly string[])=>!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(value,k));
export function settingsDraft(policy:Policy,target:Strategy|null):SettingsDraft{
 const {settings}=selectMatchingSettings(policy,target);
 return {expectedPolicyRevision:policy.revision,target,weights:{...settings.weights},disabled:[...(settings.disabled??[])],preferencePenalty:settings.preferencePenalty,minAssessedFamilies:settings.minAssessedFamilies};
}
export function prepareSettingsRevision(current:Policy,draft:SettingsDraft,ids:{policyRevision:string;settingsRevision:string}){
 selectMatchingSettings(current,null);
 if(!exact(draft,['expectedPolicyRevision','target','weights','disabled','preferencePenalty','minAssessedFamilies'])||
 draft.expectedPolicyRevision!==current.revision)throw Error('stale or invalid settings draft');
 if(draft.target!==null&&!strategies.includes(draft.target))throw Error('invalid settings target');
 if(!valid(ids.policyRevision)||ids.policyRevision===current.revision||!valid(ids.settingsRevision)||
 [current.general,...Object.values(current.byStrategy)].some(s=>s?.revision===ids.settingsRevision))throw Error('new revision required');
 if(!exact(draft.weights,families)||!Array.isArray(draft.disabled)||draft.disabled.some(id=>!isCriterion(id))||
 new Set(draft.disabled).size!==draft.disabled.length)throw Error('invalid settings fields');
 const nextSettings:Settings={revision:ids.settingsRevision,weights:{...draft.weights},disabled:[...draft.disabled],preferencePenalty:draft.preferencePenalty,minAssessedFamilies:draft.minAssessedFamilies};
 assessCriteria(nextSettings,[],[]);
 const enabledFamilies=families.filter(f=>nextSettings.weights[f]>0&&Object.entries(criteria).some(([id,d])=>d.family===f&&!nextSettings.disabled!.includes(id as Criterion)));
 if(enabledFamilies.length<nextSettings.minAssessedFamilies)throw Error('insufficient enabled families');
 const next=structuredClone(current);
 next.revision=ids.policyRevision;
 if(draft.target===null)next.general=nextSettings;else next.byStrategy[draft.target]=nextSettings;
 selectMatchingSettings(next,null);
 return next;
}
export function compareSettingsRevision(current:Policy,draft:SettingsDraft,ids:Parameters<typeof prepareSettingsRevision>[2],samples:readonly Sample[]){
 const next=prepareSettingsRevision(current,draft,ids);
 if(samples.length>100||new Set(samples.map(s=>s.id)).size!==samples.length||samples.some(s=>!valid(s.id)||typeof s.hasExceptions!=='boolean'))throw Error('invalid comparison samples');
 const rows=samples.map(s=>{
  const before=assessCriteria(selectMatchingSettings(current,s.strategy).settings,s.rules,s.facts);
  const after=assessCriteria(selectMatchingSettings(next,s.strategy).settings,s.rules,s.facts);
  return {id:s.id,strategy:s.strategy,before:before.score,after:after.score,
   beforeCoverage:before.assessedFamilies,afterCoverage:after.assessedFamilies,
   hardConflicts:[...after.hardConflicts],requiresExceptionReview:s.hasExceptions};
 });
 return {next,rows,draft:structuredClone(draft),baselineOnly:true as const,persisted:false as const,requiresExplicitActivation:true as const};
}
