export const UNASSIGNED_STAGE='unassigned';
export const ALL_OBJECTS_STAGE='';
export function pipelineStageBucket(stageId:string|null|undefined,known:readonly string[]):string{
  return stageId&&known.includes(stageId)?stageId:UNASSIGNED_STAGE;
}
export function pipelineStageLink(stageId:string):string{
  return '/pipeline?'+new URLSearchParams({stage:stageId}).toString();
}
export function visiblePipelineObject(o:{isArchived?:boolean;softDeletedAt?:string|null}):boolean{
  return !o.isArchived&&!o.softDeletedAt;
}
