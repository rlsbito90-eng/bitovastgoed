import {supabase} from '@/integrations/supabase/client';
/** Isolated staging only. Do not set this flag in production. */
export const PIPELINE_V2_WRITE_ENABLED=import.meta.env.VITE_CRM_PIPELINE_V2_WRITE_ENABLED==='true';
const db=supabase as any;
import {requireTransitionResult,type TransitionCommand} from './pipelineV2TransitionContract';
export type {TransitionCommand} from './pipelineV2TransitionContract';
export async function transitionPipeline(command:TransitionCommand) {
 if(!PIPELINE_V2_WRITE_ENABLED||!Number.isSafeInteger(command.revision)||command.revision<0||!command.fromPhase||command.fromPhase===command.target||command.reason.trim().length<3||command.reason.trim().length>500)throw new Error('Fasewijziging niet beschikbaar of ongeldig');
 const {data,error}=await db.rpc('pipeline_v2_transition',{p_kind:command.kind,p_object_id:command.objectId,p_entity_id:command.entityId,p_expected_revision:command.revision,p_target:command.target,p_reason:command.reason.trim(),p_request_id:command.requestId});
 if(error)throw error;
 return requireTransitionResult(command,data);
}

