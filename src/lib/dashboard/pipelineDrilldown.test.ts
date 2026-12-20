import {describe,it,expect} from 'vitest';
import {pipelineStageBucket,pipelineStageLink,visiblePipelineObject,UNASSIGNED_STAGE} from './pipelineDrilldown';
import {RouteScrollMemory} from '@/lib/crmRouteScroll';
describe('pipeline drilldown',()=>{
 it('excludes archived and deleted objects from the header',()=>expect([{}, {isArchived:true},{softDeletedAt:'2026-12-20'}].filter(visiblePipelineObject)).toHaveLength(1));
 it('does not silently assign unknown or absent stages to Lead',()=>{expect(pipelineStageBucket(null,['lead'])).toBe(UNASSIGNED_STAGE);expect(pipelineStageBucket('old',['lead'])).toBe(UNASSIGNED_STAGE);expect(pipelineStageBucket('lead',['lead'])).toBe('lead');});
 it('links to an exact phase',()=>expect(pipelineStageLink('closing')).toBe('/pipeline?stage=closing'));
});
describe('route scroll memory',()=>{
 it('recovers vertical and horizontal position for swipe back and explicit return, but not fresh visits',()=>{
  const memory=new RouteScrollMemory(),p={main:{top:422,left:0},panels:{'object-kanban':{top:0,left:2400}}};
  memory.save('a','/pipeline?stage=closing',p);
  expect(memory.get('a','/pipeline?stage=closing','POP')).toEqual(p);
  expect(memory.get('b','/pipeline?stage=closing','return')).toEqual(p);
  expect(memory.get('b','/pipeline','return')).toBeUndefined();
  expect(memory.get('b','/pipeline?stage=closing','fresh')).toBeUndefined();
  memory.clear();expect(memory.get('a','/pipeline?stage=closing','POP')).toBeUndefined();
 });
});
