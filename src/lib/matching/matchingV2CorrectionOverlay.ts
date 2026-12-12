// Pure V2 correction projection. No changes to original evidence or eligibility.
export const correctionKey=(relationId:string,profileId:string|null)=>relationId+':'+(profileId??'base');
export type V2Correction={id:string;previous_id:string|null;object_id:string;relation_id:string;profile_id:string|null;actor_id:string;policy_revision:string;source_revision:string;original_score:number;proposed_score:number;coverage:number;qualification:string;reason:string;recorded_at:string};
export type CorrectionOverlay={id:string;original_score:number;proposed_score:number;reason:string;recorded_at:string;requires_review:boolean;effective_score:number|null};
export function projectV2Correction(record:V2Correction|undefined,scope:{objectId:string;relationId:string;profileId:string|null;actorId:string;policyRevision:string;sourceRevision:string},weighted:{score:number|null;coverage:number|null;legacyQualification:string}|undefined):CorrectionOverlay|undefined{
 if(!record)return undefined;
 if(record.object_id!==scope.objectId||record.relation_id!==scope.relationId||record.profile_id!==scope.profileId||record.actor_id!==scope.actorId)throw Error('correction outside authorized scope');
 const valid=!!weighted&&weighted.score!==null&&record.policy_revision===scope.policyRevision&&record.source_revision===scope.sourceRevision&&record.original_score===weighted.score&&record.coverage===weighted.coverage&&record.qualification===weighted.legacyQualification;
 return {id:record.id,original_score:record.original_score,proposed_score:record.proposed_score,reason:record.reason,recorded_at:record.recorded_at,requires_review:!valid,effective_score:valid?record.proposed_score:weighted?.score??null};
}
