import {describe,it,expect} from 'vitest';
import {buildCockpitMetrics} from './cockpitMetrics';
import fixture from './cockpitMetrics.fixture.json';
describe('shared cockpit metrics',()=>{
 it('uses the existing portfolio and economic fee rules with a shared wire shape',()=>{
  expect(buildCockpitMetrics({objects:[{id:'p',vraagprijs:1000000},{id:'child',parentObjectId:'p',vraagprijs:500000},{id:'u'}],fees:[{objectId:'p',feeSource:'object',pipelineFee:20000,realizedFee:0}],year:2026,overdueTasks:2,taskScope:'visible',attention:{required:1,managed:[]}})).toEqual(fixture);
 });
 it('keeps unavailable fields distinct from known zero and records task scope',()=>{
  const unknown=buildCockpitMetrics({objects:null,fees:null,year:2026,overdueTasks:null,taskScope:'own',attention:null});
  expect(unknown.activeOfferCents).toBeNull();expect(unknown.expectedFeeCents).toBeNull();expect(unknown.attentionRequired).toBeNull();
  const empty=buildCockpitMetrics({objects:[],fees:[],year:2026,overdueTasks:0,taskScope:'visible',attention:{required:0,managed:null}});
  expect(empty.activeOfferCents).toBe(0);expect(empty.realizedFeeCents).toBe(0);expect(empty.attentionRequired).toBe(0);expect(empty.attentionDeferred).toBeNull();
 });
});
