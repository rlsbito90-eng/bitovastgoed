// V90 candidate: keep persisted object-specific corrections in the same
// authoritative projection as the current CRM facts. No migration or writes.
import {previewMatching,selectMatchingSettings} from './matchingPolicy.js';
import type {AssessmentRecord} from './matchingHistory.js';
type Input=Parameters<typeof previewMatching>[0];
const canonical=(value:unknown):string=>JSON.stringify(value,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const route=(a:Input['scope'],b:Input['scope'])=>a.objectId===b.objectId&&a.relationId===b.relationId&&a.profileId===b.profileId;
export function overlayMatchingHistory(baseline:Input,history:readonly AssessmentRecord[],expectedHead?:string|null):{input:Input;requiresReview:boolean}{
 if(baseline.exceptions.length||baseline.judgment)throw Error('baseline contains corrections');
 if(history.length>50||new Set(history.map(h=>h.id)).size!==history.length||
 history.some((h,i)=>!h.id||!route(h.input.scope,baseline.scope)||h.engine!=='v85-preview-v1'||h.recordedAt!==h.input.asOf||
 h.recordedAt!==h.result.asOf||(i+1<history.length&&h.previousId!==history[i+1].id)))throw Error('invalid matching history');
 const head=history[0];
 if(expectedHead!==undefined&&(head?.id??null)!==expectedHead)throw Error('history head changed');
 if(!head)return {input:baseline,requiresReview:false};
 const old=head.input;
 const settings=selectMatchingSettings(baseline.policy,baseline.strategy).settings.revision;
 const compatible=old.scope.sourceRevision===baseline.scope.sourceRevision&&old.policy.revision===baseline.policy.revision&&
 selectMatchingSettings(old.policy,old.strategy).settings.revision===settings;
 // Never silently migrate a correction to a different object/source/policy.
 // Preserve immutable history and surface the need for review instead.
 if(!compatible)return {input:baseline,requiresReview:old.exceptions.length>0||!!old.judgment};
 // A revision is meaningful only if it binds ALL calculation inputs.
 const staticInput=(v:Input)=>({scope:v.scope,policy:v.policy,strategy:v.strategy,rules:v.rules,facts:v.facts,protectedCriteria:v.protectedCriteria??[]});
 if(canonical(staticInput(old))!==canonical(staticInput(baseline)))throw Error('inconsistent source revision');
 if(canonical(previewMatching(old))!==canonical(head.result))throw Error('invalid stored assessment');
 const input:Input={...baseline,exceptions:structuredClone(old.exceptions),...(old.judgment?{judgment:structuredClone(old.judgment)}:{})};
 previewMatching(input);
 return {input,requiresReview:false};
}
