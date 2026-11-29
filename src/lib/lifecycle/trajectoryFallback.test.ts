import { describe,it,expect } from 'vitest';
import { candidateFallbackStage } from './trajectory';
const stages=[
  ['in_verkoop',40],['kandidaten_benaderd',50],['nda_dataroom',60],
  ['bezichtigingen',70],['biedingen_ontvangen',80],['onderhandeling',90],
  ['preferred_bidder',95],['loi',100],['closing',130],
].map(([slug,sortOrder])=>({id:String(slug),slug:String(slug),name:String(slug),sortOrder:Number(sortOrder)}));
describe('candidate-driven object stage fallback',()=>{
  it('uses the most advanced remaining candidate',()=>{
    expect(candidateFallbackStage(stages,'onderhandeling',['nda_dataroom','bezichtigingen'])?.slug).toBe('bezichtigingen');
  });
  it('returns to market when nobody remains',()=>{
    expect(candidateFallbackStage(stages,'onderhandeling',[])?.slug).toBe('in_verkoop');
  });
  it('does not fall back with a remaining candidate at the current stage',()=>{
    expect(candidateFallbackStage(stages,'onderhandeling',['onderhandeling'])).toBeUndefined();
  });
  it('preserves exclusive and definitive positions',()=>{
    for(const stage of ['preferred_bidder','loi','closing'])
      expect(candidateFallbackStage(stages,stage,[])).toBeUndefined();
  });
  it('fails closed for unknown candidate mappings and missing threshold',()=>{
    expect(candidateFallbackStage(stages,'onderhandeling',['onbekend'])).toBeUndefined();
    expect(candidateFallbackStage(stages.filter(s=>s.slug!=='preferred_bidder'),'onderhandeling',[])).toBeUndefined();
  });
});
