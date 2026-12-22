import type {Complete,PipelineObject,PipelineStage,PipelineProjection} from './dashboardV2Projection';
import {projectObject,OBJECT_LANES,numberedLaneLabel,isObjectLane,scopeForLane,type EvidenceSource} from '@/lib/pipeline/commercialPipelineV2';
export function projectCommercialDashboardPipeline(objects:Complete<PipelineObject>|null,stages:Complete<PipelineStage>|null,source:EvidenceSource):PipelineProjection|null{
 if(!objects||!stages||!source.complete||objects.rows.length!==objects.exactCount||stages.rows.length!==stages.exactCount||!stages.rows.length||stages.rows.some(s=>!s.slug||typeof s.isWon!=='boolean')||objects.rows.some(o=>typeof o.status!=='string'))return null;
 const byId=new Map(stages.rows.map(s=>[s.id,{id:s.id,slug:s.slug!,isWon:s.isWon!,isLost:s.isLost===true}]));
 const counts=new Map(OBJECT_LANES.map(l=>[l.id,0]));
 let unassigned=0,activeObjects=0;
 for(const o of objects.rows){
  const lane=projectObject(o,byId.get(o.pipelineStageId??''),source)?.lane;
  if(!lane)continue;
  if(isObjectLane(lane)){counts.set(lane,counts.get(lane)!+1);activeObjects++;}
  else if(scopeForLane(lane)==='review'){unassigned++;activeObjects++;}
 }
 return {version:1,activeObjects,unassigned,stages:OBJECT_LANES.map(l=>({id:'commercial:'+l.id,label:numberedLaneLabel('object',l),count:counts.get(l.id)!}))};
}
