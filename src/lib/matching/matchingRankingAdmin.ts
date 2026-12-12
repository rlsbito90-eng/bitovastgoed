// CRM 1.0: the central R2 ranking settings use the existing general policy
// and versioned settings draft. Only the five evidenced categories are editable.
// Preview is an object-specific comparison, not a global impact prediction.
import {MATCH_ONDERDELEN,type MatchOnderdeel} from './matchBewijskwaliteit';
import {r2RankingSettings} from './matchingR2RankingSettings';
import {settingsDraft,prepareSettingsRevision} from './matchingSettingsAdmin';
import {berekenObjectKandidaatReadModel,type ObjectCandidateReadInput} from './objectCandidateReadModel';
import type {Rendementscriterium} from '@/hooks/useRelatieMatchingData';
import type {Policy} from './matchingPolicy';
import {sourceRevision,uuid} from './matchingSourceAdapter';
import type {MatchingSnapshotTicket} from './matchingSnapshotTicket';
export type RankingWeights=Record<MatchOnderdeel,number>;
const exact=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===[...keys].sort().join(',');
export function readRankingWeights(value:unknown):RankingWeights {
 if(!exact(value,MATCH_ONDERDELEN)||MATCH_ONDERDELEN.some(k=>typeof value[k]!=='number'||!Number.isFinite(value[k])||(value[k] as number)<0||(value[k] as number)>100))throw Error('invalid ranking weights');
 return Object.fromEntries(MATCH_ONDERDELEN.map(k=>[k,value[k]])) as RankingWeights;
}
export async function rankingDraft(current:Policy,raw:unknown){
 const weights=readRankingWeights(raw);
 const draft=settingsDraft(current,null);
 const currentSettings=r2RankingSettings(current,null);
 if(MATCH_ONDERDELEN.every(f=>draft.weights[f]===weights[f]))throw Error('no change');
 for(const f of MATCH_ONDERDELEN){
  // A family disabled in the existing detailed settings is not silently
  // reenabled by this limited editor.
  if(currentSettings.weights[f]===0&&draft.weights[f]>0&&weights[f]!==draft.weights[f])throw Error('family disabled in detailed settings');
 }
 draft.weights={...draft.weights,...weights};
 const digest=await sourceRevision({previous:current.revision,weights});
 const next=prepareSettingsRevision(current,draft,{policyRevision:'r2-policy-'+digest,settingsRevision:'r2-settings-'+digest});
 const projected=r2RankingSettings(next,null);
 if(MATCH_ONDERDELEN.some(f=>weights[f]!==current.general.weights[f]&&projected.weights[f]===currentSettings.weights[f]))throw Error('disabled family has no effect');
 if(MATCH_ONDERDELEN.filter(f=>projected.weights[f]>0).length<projected.minimum)throw Error('insufficient supported families');
 return next;
}
type Input={actorId:string;objectId:string;rawRevision:string;policy:Policy;input:ObjectCandidateReadInput;criteria:ReadonlyMap<string,readonly Rendementscriterium[]>;names:ReadonlyMap<string,string>};
export function rankingSettingsView(policy:Policy,writeEnabled:boolean){
 const projected=r2RankingSettings(policy,null);
 return {policy_revision:policy.revision,settings_revision:projected.settingsRevision,weights:Object.fromEntries(MATCH_ONDERDELEN.map(f=>[f,policy.general.weights[f]])),effective_weights:projected.weights,minimum:projected.minimum,write_enabled:writeEnabled};
}
async function binding(s:Input,weights:RankingWeights,next:Policy){
 return {userId:s.actorId,objectId:s.objectId,revision:await sourceRevision({purpose:'r2-ranking-settings-preview-v1',raw:s.rawRevision,policy:s.policy,weights,next})};
}
export async function rankingPreview(s:Input,raw:unknown,ticket:MatchingSnapshotTicket,now:number){
 const weights=readRankingWeights(raw),next=await rankingDraft(s.policy,weights);
 const rows=(policy:Policy)=>berekenObjectKandidaatReadModel({...s.input,rankingSettings:r2RankingSettings(policy,null)},s.criteria);
 const before=rows(s.policy),after=rows(next);
 const previous=new Map(before.map((r,i)=>[r.relatieId,i+1]));
 if(before.length!==after.length||after.some(r=>!previous.has(r.relatieId)))throw Error('ranking changed eligibility');
 const preview=after.slice(0,25).map((r,i)=>({relation_id:r.relatieId,company:s.names.get(r.relatieId)??'Relatie',before_rank:previous.get(r.relatieId)!,after_rank:i+1}));
 const signed=await ticket.issue(await binding(s,weights,next),now);
 return {object_id:s.objectId,policy_revision:s.policy.revision,weights,preview,total:after.length,ticket:signed.id,expires:signed.expires,persisted:false,global_effect:true,all_existing_exceptions_require_review:true};
}
export async function confirmRankingPreview(s:Input,raw:unknown,id:string,ticket:MatchingSnapshotTicket,now:number){
 if(!uuid(id))throw Error('invalid preview ticket');
 const weights=readRankingWeights(raw),next=await rankingDraft(s.policy,weights);
 if(await ticket.verify(id,await binding(s,weights,next),now)===null)throw Error('preview expired or changed');
 return next;
}
