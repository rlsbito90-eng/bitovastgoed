import type {ObjectVastgoed,PipelineStage} from '@/data/mock-data';
import {OBJECT_LANES,isObjectLane,projectObject,type EvidenceSource,type ObjectLane} from './commercialPipelineV2';
import {supabase} from '@/integrations/supabase/client';

export type ObjectMoveSnapshot={id:string;version:string;manualLane:ObjectLane|null;lane:ObjectLane};
const activeStatus=new Set(['te_beoordelen','beschikbaar','onder_optie','verkocht']);
export function objectMoveSnapshot(o:ObjectVastgoed|undefined,stages:readonly PipelineStage[],source:EvidenceSource,blocked=false):ObjectMoveSnapshot|null{
 if(!o||blocked||!o.updatedAt||!Number.isFinite(Date.parse(o.updatedAt))||!activeStatus.has(o.status)||o.isArchived||o.archivedAt||o.softDeletedAt)return null;
 const stage=stages.find(s=>s.id===o.pipelineStageId&&s.pipelineId===o.pipelineId&&s.isActive!==false);
 if(!stage||stage.isWon||stage.isLost)return null;
 const projected=projectObject(o,stage,source);
 if(!projected||!isObjectLane(projected.lane))return null;
 return {id:o.id,version:o.updatedAt,manualLane:isObjectLane(o.commercialPipelineLane)?o.commercialPipelineLane:null,lane:projected.lane};
}
export function objectMoveOptions(snapshot:ObjectMoveSnapshot){
 return OBJECT_LANES.filter(l=>l.id!==snapshot.lane);
}
export type ConfirmedObjectMove={id:string;lane:ObjectLane;version:string;previousVersion:string};
export async function saveObjectBoardMove(snapshot:ObjectMoveSnapshot,target:ObjectLane):Promise<ConfirmedObjectMove>{
 if(!isObjectLane(target)||target===snapshot.lane)throw new Error('Ongeldige fasewijziging.');
 const result=await (supabase as any).rpc('bito_web_commercial_phase_move_v1',{
  p_id:snapshot.id,p_expected_updated_at:snapshot.version,p_expected_lane:snapshot.manualLane,p_target_lane:target,
 });
 const data=result.data;
 if(result.error)throw new Error('Fasewijziging niet bevestigd. Laad het dossier opnieuw.');
 if(data?.outcome==='stale')throw new Error('Dossier tussentijds gewijzigd. Laad opnieuw.');
 if(data?.outcome!=='confirmed'||data.id!==snapshot.id||data.lane!==target||typeof data.updated_at!=='string'||!Number.isFinite(Date.parse(data.updated_at))||Date.parse(data.updated_at)<Date.parse(snapshot.version))throw new Error('Fasewijziging niet bevestigd. Laad het dossier opnieuw.');
 return {id:data.id,lane:target,version:data.updated_at,previousVersion:snapshot.version};
}

export const PHASE_ACTIONS:Readonly<Record<ObjectLane,readonly {id:string;label:string}[]>>={
 intake:[{id:'prepare',label:'Voorbereiding opvolgen'}],
 matching:[{id:'contact',label:'Matching en benadering opvolgen'}],
 information:[{id:'information',label:'Informatie of NDA opvolgen'}],
 indication_viewing:[{id:'indication',label:'Indicatie opvolgen'},{id:'viewing',label:'Bezichtiging plannen'}],
 bidding:[{id:'bid',label:'Bieding of onderhandeling opvolgen'}],
 intent_dd:[{id:'intent',label:'Intentie opvolgen'},{id:'dd',label:'Due diligence opvolgen'}],
 agreement:[{id:'agreement',label:'Koopovereenkomst opvolgen'}],
 notary:[{id:'delivery',label:'Controleren of notariële levering is geslaagd'},{id:'payment',label:'Controleren of courtage is ontvangen'}],
};
export async function planObjectPhase(snapshot:ObjectMoveSnapshot,action:string,date:string,time:string){
 if(snapshot.manualLane!==snapshot.lane||!PHASE_ACTIONS[snapshot.lane].some(a=>a.id===action)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{2}:\d{2}$/.test(time))throw new Error('Kies een vervolgactie, datum en tijd.');
 const {data,error}=await (supabase as any).rpc('bito_web_commercial_phase_plan_v1',{
 p_id:snapshot.id,p_expected_updated_at:snapshot.version,p_lane:snapshot.lane,p_action:action,p_date:date,p_time:time,
 });
 if(error||data?.outcome!=='confirmed'||typeof data.task_id!=='string')throw new Error(data?.outcome==='stale'?'Fase tussentijds gewijzigd. Laad opnieuw.':'Planning niet opgeslagen. Controleer de datum en tijd.');
 return data.task_id as string;
}
