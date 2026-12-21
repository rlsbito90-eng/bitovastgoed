import {describe,it,expect} from 'vitest';
import {requireTransitionResult,type TransitionCommand,type TransitionResult} from './pipelineV2TransitionContract';
const command:TransitionCommand={kind:'candidate',objectId:'o',entityId:'c',revision:4,fromPhase:'match_gevonden',target:'interesse_ontvangen',reason:'Interesse',requestId:'request'};
const valid:TransitionResult={kind:'candidate',object_id:'o',entity_id:'c',from_phase:'match_gevonden',to_phase:'interesse_ontvangen',revision:5,replayed:false};
describe('Exact pipeline RPC acknowledgement',()=>{
 it('accepts verified results and same-request replay',()=>{
  expect(requireTransitionResult(command,valid)).toEqual(valid);
  expect(requireTransitionResult(command,{...valid,revision:7,replayed:true}).replayed).toBe(true);
 });
 it.each([null,{}, {...valid,kind:'object'},{...valid,object_id:'other'},{...valid,entity_id:'other'},{...valid,from_phase:'nda_getekend'},{...valid,to_phase:'onderhandeling'},{...valid,revision:4},{...valid,revision:4.5},{...valid,revision:'5'},{...valid,replayed:undefined}])('rejects mismatched/incomplete acknowledgement %#',value=>{
  expect(()=>requireTransitionResult(command,value)).toThrow('Fasewijziging niet verifieerbaar');
 });
});
