// Shared authorized V2 workflow previews. No database or network mutation.
// A preview is not a write authorization; server must revalidate in a transaction.
import {berekenObjectKandidaatReadModel,beoordeelHandmatigGeselecteerdeRelatie,type ObjectCandidateReadInput} from './objectCandidateReadModel';
import type {Rendementscriterium} from '@/hooks/useRelatieMatchingData';
import {MatchingStale} from './matchingReadService';
import {uuid} from './matchingSourceAdapter';
type Source={input:ObjectCandidateReadInput;criteria:ReadonlyMap<string,readonly Rendementscriterium[]>;names:ReadonlyMap<string,string>};
const exact=(v:Record<string,unknown>,keys:string)=>Object.keys(v).sort().join(',')===keys.split(',').sort().join(',');
const reasons=['type','locatie','budget','rendement','strategie','huursituatie','staat','overig'];
export function previewV2Decision(source:Source,q:Record<string,unknown>,revision:string){
 if(!exact(q,'object_id,relation_ids,status,reason')||q.object_id!==source.input.object.id||!Array.isArray(q.relation_ids)||q.relation_ids.length<1||q.relation_ids.length>25||!q.relation_ids.every(uuid)||new Set(q.relation_ids.map(x=>x.toLowerCase())).size!==q.relation_ids.length||!(q.status==='interessant'&&q.reason===null||q.status==='afgewezen'&&typeof q.reason==='string'&&reasons.includes(q.reason)))throw new MatchingStale('invalid decision');
 const ids=q.relation_ids as string[];
 const eligible=new Set(berekenObjectKandidaatReadModel(source.input,source.criteria).map(r=>r.relatieId));
 if(ids.some(id=>!eligible.has(id)||source.input.excludedSellerRelations?.has(id)||source.input.reedsGekoppeld.has(id)||source.input.besluiten[id]?.status==='afgewezen'||!source.names.get(id)))throw new MatchingStale('candidate selection changed');
 return {object_id:source.input.object.id,relation_ids:[...ids],status:q.status,reason:q.reason,revision,companies:ids.map(id=>({id,name:source.names.get(id)!})),write_enabled:false as const,read_only:true as const};
}
export function previewV2Correction(source:Source,q:Record<string,unknown>,revision:string){
 if(!exact(q,'object_id,relation_id,profile_id,score,reason')||q.object_id!==source.input.object.id||!uuid(q.relation_id)||!(q.profile_id===null||uuid(q.profile_id))||typeof q.score!=='number'||!Number.isInteger(q.score)||q.score<0||q.score>100||typeof q.reason!=='string'||q.reason.trim().length<1||q.reason.length>1000||q.reason.includes('\0'))throw new MatchingStale('invalid correction');
 const a=beoordeelHandmatigGeselecteerdeRelatie(source.input,source.criteria,q.relation_id);
 const r=a.beoordeling?.financieleRoutes.find(r=>r.route.zoekprofielId===q.profile_id);
 if(!r||!r.weighted||r.weighted.score===null||a.reedsGekoppeld||a.besluit==='afgewezen'||source.input.excludedSellerRelations?.has(q.relation_id)||!source.names.get(q.relation_id))throw new MatchingStale('candidate requires review');
 if(q.score===r.weighted.score)throw new MatchingStale('no correction');
 // Keep the original computed score, coverage and qualification. Commercial
 // correction may not make a hard conflict eligible or fabricate evidence.
 return {object_id:source.input.object.id,relation_id:q.relation_id,profile_id:q.profile_id,revision,original_score:r.weighted.score,proposed_score:q.score,coverage:r.weighted.coverage,qualification:r.route.kwalificatie,reason:q.reason.trim(),write_enabled:false as const,read_only:true as const,persisted:false as const};
}
