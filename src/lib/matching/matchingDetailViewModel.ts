// V85.7A shared presentation contract. No scoring, writes or authorization.
import {criteria,families,type Family,type Criterion} from './matchingCriteriaCatalog';
import type {previewMatching} from './matchingPolicy';
import type {AssessmentRecord} from './matchingHistory';
type Preview=ReturnType<typeof previewMatching>;
type Scope=Preview['scope'];
export type LegacyAssessment={fit:number|null;priority:string;assessed:number|null;total:number|null};
const labels:Record<Family,string>={vastgoed:'Vastgoedtype',locatie:'Locatie',objectkenmerken:'Objectkenmerken',eigendom:'Eigendom en erfpacht',planologie:'Planologie en vergunningen',strategie:'Investeringsstrategie',budget:'Budget',rendement:'Rendement',verhuur:'Verhuursituatie',financiering:'Financiering',transactiesnelheid:'Transactiesnelheid',transactievorm:'Transactievorm',risico:'Risico'};
const statuses={passend:'Passend',afwijkend:'Afwijkend',onbekend:'Nog te verifiëren',niet_van_toepassing:'Niet van toepassing'} as const;
const priorities={kansrijk:'Kansrijk',controleren:'Controleren',niet_aanbevolen:'Niet aanbevolen'} as const;
const sameRoute=(a:Scope,b:Scope)=>a.objectId===b.objectId&&a.relationId===b.relationId&&a.profileId===b.profileId;
const sameScope=(a:Scope,b:Scope)=>sameRoute(a,b)&&a.sourceRevision===b.sourceRevision;
type Input={scope:Scope;profileName:string|null;mode:'suggestion'|'manual';legacy:LegacyAssessment|null;
 preview:Preview|null;history:readonly AssessmentRecord[]};
export function buildMatchingDetail(input:Input){
 const {scope,preview,legacy,history}=input;
 if(preview&&!sameScope(scope,preview.scope))throw Error('foreign or stale preview');
 if((scope.profileId===null)!==(input.profileName===null))throw Error('profile label does not match route');
 if(input.profileName!==null&&!input.profileName.trim())throw Error('empty profile label');
 if(history.length>50||new Set(history.map(h=>h.id)).size!==history.length||
 history.some(h=>!sameRoute(scope,h.input.scope)||!sameScope(h.input.scope,h.result.scope)||
 h.engine!=='v85-preview-v1'||h.recordedAt!==h.result.asOf))throw Error('invalid history page');
 const effective=preview?.effective;
 const hard=new Set<Criterion>(effective?.hardConflicts??[]);
 const exceptionById=new Map(preview?.applied.map(e=>[e.criterion,e])??[]);
 const sections=families.flatMap(family=>{
  const rows=(effective?.details??[]).filter(d=>d.family===family).map(d=>({
   id:d.id,label:criteria[d.id].label,status:d.status,statusLabel:statuses[d.status],
   importance:d.importance,reason:d.reason,eligibleForScore:d.scoring&&d.status!=='niet_van_toepassing',countsForScore:d.scoring&&(d.status==='passend'||d.status==='afwijkend'),
   hardConflict:hard.has(d.id),exception:exceptionById.has(d.id)
  })).sort((a,b)=>Number(b.hardConflict)-Number(a.hardConflict));
  return rows.length?[{family,label:labels[family],rows}]:[];
 });
 const qualification=effective===undefined?'niet_berekend':hard.size>0?'harde_afwijking':
 effective.score===null?'onvoldoende_onderbouwing':effective.details.some(d=>d.status==='onbekend'&&d.importance==='hard')?'harde_eis_verifieren':'beoordeling_beschikbaar';
 const qualificationLabel={niet_berekend:'Niet berekend',harde_afwijking:'Harde afwijking',onvoldoende_onderbouwing:'Onvoldoende onderbouwing',harde_eis_verifieren:'Harde eis verifiëren',beoordeling_beschikbaar:'Beoordeling beschikbaar'}[qualification];
 return {version:'v85-detail-v1' as const,scope:{...scope},mode:input.mode,profileLabel:input.profileName??'Algemeen profiel',
  summary:{legacyScore:legacy?.fit??null,legacyAdvice:legacy?priorities[legacy.priority as keyof typeof priorities]??'Niet beschikbaar':null,
   score:effective?.score??null,baselineScore:preview?.baseline.score??null,
   assessedFamilies:effective?.assessedFamilies??null,relevantFamilies:effective?.relevantFamilies??null,
   assessedCriteria:effective?.assessedCriteria??null,relevantCriteria:effective?.relevantCriteria??null,
   hardConflicts:effective?hard.size:null,openChecks:effective?effective.details.filter(d=>d.status==='onbekend'&&(d.scoring||d.importance==='hard')).length:null,
   qualification,qualificationLabel,asOf:preview?.asOf??null,policyRevision:preview?.policyRevision??null},
  sections,commercial:preview?.judgment?{...preview.judgment,scope:{...preview.judgment.scope}}:null,
  history:history.map(h=>({id:h.id,recordedAt:h.recordedAt,policyRevision:h.result.policyRevision,sourceRevision:h.result.scope.sourceRevision,
   baselineScore:h.result.baseline.score,score:h.result.effective.score,hardConflicts:h.result.effective.hardConflicts.length,
   assessedFamilies:h.result.effective.assessedFamilies,relevantFamilies:h.result.effective.relevantFamilies})),
  exceptionCount:preview?preview.applied.length:null,readOnly:true as const};
}
export type MatchingDetailViewModel=ReturnType<typeof buildMatchingDetail>;
