import {describe,it,expect} from 'vitest';
import {projectCommercialDashboardPipeline} from './commercialDashboardPipeline';
describe('dashboard mirrors commercial lanes',()=>{
 it('uses explicit commercial phase without inventing notarial evidence; keeps history and hold out',()=>{
  const base={isArchived:false,status:'beschikbaar',pipelineStageId:'s'};
  const stage={id:'s',name:'Lead',sortOrder:1,isActive:true,isLost:false,isWon:false,slug:'lead'};
  const objects=[{...base,id:'a'},{...base,id:'b',commercialPipelineLane:'notary'},{...base,id:'c',commercialPipelineLane:'bidding',isArchived:true},{...base,id:'d',status:'on_hold'},{...base,id:'e',pipelineStageId:'missing'}];
  const result=projectCommercialDashboardPipeline({rows:objects,exactCount:objects.length},{rows:[stage],exactCount:1},{complete:true,offers:[]})!;
  expect(result.activeObjects).toBe(3);expect(result.stages).toHaveLength(8);
  expect(result.stages[0].count).toBe(1);expect(result.stages[7].count).toBe(1);expect(result.unassigned).toBe(1);
 });
});
