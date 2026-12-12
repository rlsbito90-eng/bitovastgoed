// CRM 1.0: ranking adapter for the five existing R2 evidence families.
// No implied confirmation, hard-rule waiver, or score for missing facts.
// The detailed V85 policy score remains a separate assessment; these are
// R2 ordering weights only, not a replacement for criterion-level scoring.
import type {MatchBewijskwaliteit,MatchOnderdeel} from './matchBewijskwaliteit';
import {MATCH_ONDERDELEN,vergelijkMatchBewijs} from './matchBewijskwaliteit';
import {selectMatchingSettings,type Policy,type Strategy} from './matchingPolicy';
import {criteria,criterionIds,type Family} from './matchingCriteriaCatalog';
export type R2RankingSettings={policyRevision:string;settingsRevision:string;weights:Record<MatchOnderdeel,number>;minimum:number};
export function r2RankingSettings(policy:Policy,strategy:Strategy|null):R2RankingSettings{
 const {settings,policyRevision}=selectMatchingSettings(policy,strategy);
 const disabled=new Set(settings.disabled??[]);
 const weights=Object.fromEntries(MATCH_ONDERDELEN.map(f=>[f,criterionIds.filter(id=>criteria[id].family===f).every(id=>disabled.has(id))?0:settings.weights[f as Family]])) as Record<MatchOnderdeel,number>;
 return {policyRevision,settingsRevision:settings.revision,weights,minimum:settings.minAssessedFamilies};
}
export function weightedR2Evidence(evidence:MatchBewijskwaliteit|null,settings:R2RankingSettings){
 if(!evidence)return {score:null,positive:0,negative:0,assessed:0,coverage:0};
 let positive=0,negative=0,assessed=0;
 for(const f of MATCH_ONDERDELEN){
  const w=settings.weights[f],status=evidence.onderdelen[f];
  if(!w)continue;
  if(status==='passend'){positive+=w;assessed++;}
  else if(status==='afwijkend'){negative+=w;assessed++;}
 }
 const coverage=positive+negative;
 return {score:assessed>=settings.minimum&&coverage>0?Math.round(100*positive/coverage):null,positive,negative,assessed,coverage};
}
// Preserve R2 priority and shortlist outside this comparator. Do not rank
// a high percentage on sparse evidence above stronger absolute evidence.
// Below the minimum, preserve the original evidence ordering.
export function compareWeightedR2(a:MatchBewijskwaliteit|null,b:MatchBewijskwaliteit|null,settings:R2RankingSettings){
 const x=weightedR2Evidence(a,settings),y=weightedR2Evidence(b,settings);
 // A total ordering is necessary for stable pagination: no pairwise switch
 // between unrelated comparators. Verified coverage first, weighted evidence
 // second, then deterministic legacy ordering. No score for unverified rows.
 const usable=Number(y.score!==null)-Number(x.score!==null);
 if(usable)return usable;
 if(x.score===null&&y.score===null)return vergelijkMatchBewijs(a,b);
 return y.positive-x.positive||x.negative-y.negative||y.coverage-x.coverage||vergelijkMatchBewijs(a,b);
}
