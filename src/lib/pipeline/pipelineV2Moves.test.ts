import {describe,it,expect} from 'vitest';
import {moveOptions} from './pipelineV2Moves';
describe('V2 confirmed phase choices',()=>{
 it('requires an exact permitted subphase and supports backward movement',()=>{
  expect(moveOptions('object',{lane:'matching',legacy:'kandidaten_benaderd'},'intake')).toEqual(['lead','gekwalificeerd','in_voorbereiding']);
  expect(moveOptions('candidate',{lane:'viewing',legacy:'bezichtiging_gepland'},'indication')).toEqual(['indicatieve_bieding']);
 });
 it('never guesses transaction, terminal or uncertain milestones',()=>{
  expect(moveOptions('object',{lane:'bidding',legacy:'onderhandeling'},'notary')).toEqual([]);
  expect(moveOptions('object',{lane:'agreement',legacy:'koopovereenkomst'},'matching')).toEqual([]);
  expect(moveOptions('candidate',{lane:'review',legacy:'indicatieve_bieding'},'viewing')).toEqual([]);
  expect(moveOptions('object',{lane:'matching',legacy:'in_verkoop'},'bidding')).toEqual(['onderhandeling']);
  expect(moveOptions('candidate',{lane:'bidding',legacy:'commerciele_overeenstemming'},'viewing')).toEqual([]);
  expect(moveOptions('candidate',{lane:'information',legacy:'unknown_future_milestone'},'viewing')).toEqual([]);
  expect(moveOptions('object',{lane:'matching',legacy:null},'intake')).toEqual([]);
  expect(moveOptions('object',{lane:'indication_viewing',legacy:'biedingen_ontvangen'},'intake')).toEqual(['lead','gekwalificeerd','in_voorbereiding']);
 });
});
