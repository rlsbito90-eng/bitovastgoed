import {describe,it,expect} from 'vitest';
import {verifiedRows,sourceStatus,aggregateStatus,planningCoversTasks} from './sourceHealth';
describe('dashboard completeness',()=>{
 it('distinguishes known empty from missing or partial sources',()=>{
  expect(verifiedRows({data:[],count:0})).toBe(true);
  for(const r of [{data:[],count:null},{data:[],count:1},{data:null,count:0},{data:[1],count:2},{data:[],count:0,error:'network'}])expect(sourceStatus(r)).toBe('onvolledig');
 });
 it('never promotes an incomplete source to ready',()=>{
  expect(aggregateStatus('klaar','laden')).toBe('laden');
  expect(aggregateStatus('klaar','onvolledig','laden')).toBe('onvolledig');
  expect(aggregateStatus('klaar','klaar')).toBe('klaar');
 });
 it('requires a planning row even for a visible task with no planned date',()=>{
  expect(planningCoversTasks([{id:'t'}],[])).toBe(false);
  expect(planningCoversTasks([{id:'t'}],[{id:'t'}])).toBe(true);
 });
});
