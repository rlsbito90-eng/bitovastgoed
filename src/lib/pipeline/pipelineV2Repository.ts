import {supabase} from '@/integrations/supabase/client';
import {DEFAULT_PIPELINE_WEIGHTS,validPipelineWeights,type PipelineWeights} from './pipelineV2Finance';
/** Never turn this on in a production build before staged Supabase + full acceptance. */
export const PIPELINE_V2_WRITE_ENABLED=import.meta.env.VITE_CRM_PIPELINE_V2_WRITE_ENABLED==='true';
export type Settings={revision:number;weights:PipelineWeights;canEdit:boolean};
export const defaultSettings:Settings={revision:0,weights:{...DEFAULT_PIPELINE_WEIGHTS},canEdit:false};
const db=supabase as any;
function parseSettings(result:unknown):Settings {
 const r=result as {revision?:unknown;weights?:unknown;can_edit?:boolean};
 if(!r||!Number.isSafeInteger(r.revision)||Number(r.revision)<0||!validPipelineWeights(r.weights))throw new Error('Pipeline-instellingen onvolledig');
 return {revision:Number(r.revision),weights:r.weights,canEdit:r.can_edit===true};
}
export async function readPipelineSettings():Promise<Settings> {
 if(!PIPELINE_V2_WRITE_ENABLED)return defaultSettings;
 const {data,error}=await db.rpc('pipeline_v2_settings');if(error)throw error;
 return parseSettings(data);
}
export async function savePipelineSettings(revision:number,weights:PipelineWeights):Promise<Settings> {
 if(!PIPELINE_V2_WRITE_ENABLED||!validPipelineWeights(weights)||!Number.isSafeInteger(revision)||revision<0)throw new Error('Pipeline-instellingen niet beschikbaar of ongeldig');
 const {data,error}=await db.rpc('pipeline_v2_update_settings',{p_revision:revision,p_weights:weights});if(error)throw error;
 return parseSettings(data);
}
export type TransitionCommand={kind:'object'|'candidate';objectId:string;entityId:string;revision:number;target:string;reason:string;requestId:string};
export async function transitionPipeline(command:TransitionCommand) {
 if(!PIPELINE_V2_WRITE_ENABLED||!Number.isSafeInteger(command.revision)||command.revision<0||command.reason.trim().length<3)throw new Error('Fasewijziging niet beschikbaar of ongeldig');
 const {data,error}=await db.rpc('pipeline_v2_transition',{p_kind:command.kind,p_object_id:command.objectId,p_entity_id:command.entityId,p_expected_revision:command.revision,p_target:command.target,p_reason:command.reason.trim(),p_request_id:command.requestId});
 if(error)throw error;
 if(!data||data.object_id!==command.objectId||data.entity_id!==command.entityId||data.to_phase!==command.target||!Number.isSafeInteger(data.revision))throw new Error('Fasewijziging niet verifieerbaar; laad het dossier opnieuw');
 return data;
}

export type DeliveryPlan={id:string;deal_id:string;object_id:string;state:'planned'|'superseded'|'cancelled'|'review';delivery_date:string;delivery_time:string;certainty:'internal'|'confirmed';stop_reason?:string;created_at:string};
export async function readDeliveryPlans(dealId:string):Promise<DeliveryPlan[]>{
 if(!PIPELINE_V2_WRITE_ENABLED)throw new Error('Leveringsplanning nog niet geactiveerd');
 const {data,error}=await db.rpc('pipeline_v2_delivery_history',{p_deal:dealId});
 if(error)throw error;
 if(!Array.isArray(data)||data.some(r=>r.deal_id!==dealId||typeof r.id!=='string'))throw new Error('Leveringsbron onvolledig');
 return data;
}
export async function saveDeliveryPlan(p:{objectId:string;dealId:string;revision:number;previous:string|null;day:string;time:string;certainty:'internal'|'confirmed';requestId:string}):Promise<DeliveryPlan>{
 if(!PIPELINE_V2_WRITE_ENABLED||!Number.isSafeInteger(p.revision)||!p.day||!p.time)throw new Error('Leveringsplanning niet beschikbaar');
 const {data,error}=await db.rpc('pipeline_v2_plan_delivery',{p_object:p.objectId,p_deal:p.dealId,p_revision:p.revision,p_previous:p.previous,p_day:p.day,p_time:p.time,p_certainty:p.certainty,p_request:p.requestId});
 if(error)throw error;
 if(!data||data.object_id!==p.objectId||data.deal_id!==p.dealId||!data.id)throw new Error('Planning niet bevestigd; laad opnieuw');
 return data;
}
