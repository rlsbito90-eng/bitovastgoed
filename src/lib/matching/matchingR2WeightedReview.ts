// Isolated adapter for the existing R2 evidence: no confirmation inferred.
// R2 deviations are not confirmed hard/soft rules. Conservative zero points
// via the scoring kernel's hard state; the published legacy qualification
// stays authoritative and the adapter never publishes inferred hard conflicts.
import {assessBitoStandard} from './bitoStandardScoringReview.mjs';
import {supplementalWeightDetails} from './bitoSupplementalWeightReview.mjs';
import type {SupplementalComparison} from './matchingExtendedHttpsSource';
import type {MatchBewijskwaliteit} from './matchBewijskwaliteit';
import type {ProfielRoute} from './rolMandaatAdapter';
export function projectR2WeightedReview(quality:MatchBewijskwaliteit|null, route:Pick<ProfielRoute,'kwalificatie'>,supplemental?:readonly SupplementalComparison[],previewWeights?:Readonly<Record<string,number>>){
 const details=(['locatie','vastgoed','strategie','budget','rendement'] as const).map(family=>{
  const v=quality?.onderdelen[family];
  return {id:family,family,status:v==='passend'?'passend':v==='afwijkend'?'afwijkend':'onbekend',
   importance:v==='afwijkend'?'hard':v==='passend'?'voorkeur':'onbekend'};
 });
 const result=assessBitoStandard([...details,...(supplemental===undefined?[]:supplementalWeightDetails(supplemental,'recorded_preferences_preview'))],previewWeights);
 const extra=result.groups.find((g:{group:string})=>g.group==='aanvullend');
 return {score:result.score as number|null,coverage:result.coverage as number|null,
  positive:result.positive as number,knownWeight:result.knownWeight as number,
  groups:result.groups.map((g:{group:string;weight:number;points:number|null;state:string})=>({group:g.group,weight:g.weight,points:g.points,
   state:g.state==='hard'?'afwijkend':g.state})),
  ...(supplemental===undefined?{}:{supplementalPoints:(extra?.points??null) as number|null}),
  provisional:true as const,legacyQualification:route.kwalificatie};
}
export type R2WeightedReview=ReturnType<typeof projectR2WeightedReview>;
// Compare verified absolute positive points before coverage-normalized ratios.
// Caller must first preserve shortlist, R2 priority and exclusion checks.
export function compareR2WeightedReview(a:R2WeightedReview,b:R2WeightedReview){
 return Number(b.score!==null)-Number(a.score!==null)||
  b.positive-a.positive||(a.knownWeight-a.positive)-(b.knownWeight-b.positive)||
  b.knownWeight-a.knownWeight;
}
