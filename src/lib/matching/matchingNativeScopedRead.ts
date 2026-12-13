// Server-only adapter for an already database-authorized native source.
// Deliberately never receives a native bearer or creates a Supabase JWT.
// The caller must complete the native provider refresh before and after the
// projection. Stage fixture source is NOT a general production source.
import {decodeExtendedMatchingSource,compareRecordedSupplemental} from './matchingExtendedHttpsSource';
import {sourceRevision,uuid} from './matchingSourceAdapter';
import {bepaalObjectAanbiederRelaties} from './objectAanbiederUitsluiting';
import {validatePreviewWeights} from './bitoStandardScoringReview.mjs';
import {berekenObjectKandidaatReadModel} from './objectCandidateReadModel';
import {projectMobileMatching} from './mobileMatchingProjection';
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:unknown,keys:string):x is Record<string,unknown>=>obj(x)&&Object.keys(x).sort().join(',')===keys.split(',').sort().join(',');
const fail=()=>new Error('Native matching source denied');
export async function projectNativeAuthorizedMatching(raw:unknown,expectedObject:string,snapshotId:string){
 if(!uuid(expectedObject)||!uuid(snapshotId)||!exact(raw,'identity,revision,objectId,authorizedRelations,source,policy')||!exact(raw.identity,'account,workspace,session')||!Object.values(raw.identity).every(uuid)||!uuid(raw.revision)||raw.objectId!==expectedObject||
 !Array.isArray(raw.authorizedRelations)||raw.authorizedRelations.length>50000||!raw.authorizedRelations.every(uuid)||new Set(raw.authorizedRelations).size!==raw.authorizedRelations.length||!exact(raw.policy,'revision,previous_revision,restored_from,weights')||!uuid(raw.policy.revision)||!(raw.policy.previous_revision===null||uuid(raw.policy.previous_revision))||!(raw.policy.restored_from===null||uuid(raw.policy.restored_from)))throw fail();
 const allowed=new Set(raw.authorizedRelations),policy={...raw.policy,weights:validatePreviewWeights(raw.policy.weights)};
 if(new TextEncoder().encode(JSON.stringify(raw.source)).byteLength>8388608)throw fail();
 const extended=decodeExtendedMatchingSource(raw.source,expectedObject),source=extended.source;
 const actual=source.input.relaties.map(r=>r.id);
 // No post-ranking filtering. Reject incomplete or excessive input up front.
 if(source.actor!==raw.identity.account||actual.length!==allowed.size||actual.some(id=>!allowed.has(id))||[...source.input.reedsGekoppeld].some(id=>!allowed.has(id)))throw fail();
 const seller=bepaalObjectAanbiederRelaties(source.input.object,source.input.relaties,source.contacts);
 // Stage-only source includes the direct seller identity. Do not rank when
 // a declared seller/owner/intermediary ID cannot be checked in the source.
 if([source.input.object.verkoperRelatieId,source.input.object.eigenaarRelatieId,source.input.object.aanbiederRelatieId].some(id=>id&&!allowed.has(id)))throw fail();
 const supplementalReview=new Map([...extended.profiles].map(([id,p])=>[id,compareRecordedSupplemental(extended.object,p)]));
 const input={...source.input,weightedReview:true as const,previewWeights:policy.weights,excludedSellerRelations:seller,supplementalReview};
 const rows=berekenObjectKandidaatReadModel(input,source.criteria);
 const page=projectMobileMatching({id:snapshotId,objectId:expectedObject,complete:true,rows,names:source.names,decisions:input.besluiten,weightedReview:true},{object_id:expectedObject,page:1,snapshot_id:null});
 const result={...page,source_version:'v2',policy_revision:policy.revision,active_weights:policy.weights,rows:page.rows.map(r=>({...r,supplemental_review:compareRecordedSupplemental(extended.object,r.profile_id===null?undefined:extended.profiles.get(r.profile_id))}))};
 // Evidence hash is server-only; no raw snapshots, IDs of denied parties,
 // account tokens or provider credentials leave this adapter.
 await sourceRevision({source:raw.source,policy});
 return {identity:raw.identity,revision:raw.revision,objectId:expectedObject,authorizedRelations:[...allowed],page:result};
}
