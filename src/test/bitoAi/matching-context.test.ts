import { describe,it,expect } from 'vitest';
import { buildMatchReview } from '@/lib/bitoAi/matchingContext';

import { candidate } from './matching-fixture';
describe('minimized matching analysis context',()=>{
  it('only sends codes, controlled categories and counts; no source identifiers or free text',()=>{
    const r=buildMatchReview([candidate()],true)!;
    for(const hidden of ['secret-id','Confidential Candidate Name','secret-route-key','secret-profile','Secret Profile Name','secret-owner-id','secret description','Private address','Private contact','Private budget','Sensitive condition','Sensitive amount'])expect(r.text).not.toContain(hidden);
    expect(r.rows[0]).toMatchObject({code:'K1',crmPrioriteit:'controleren',criteria:{vastgoed:'passend',strategie:'niet_ingevuld',locatie:'controle',budget:'afwijkend',rendement:'controle'},voorwaardenPerSoort:{hard:1},openControlepunten:1});
    expect(r.labels).toEqual([{code:'K1',label:'Confidential Candidate Name',id:'secret-id'}]);
    expect(r.text).toContain('"isPortefeuille": true');
    expect(r.text).not.toContain('aansluiting');
  });
  it('preserves selected order; duplicates, empty and >8 are refused',()=>{
    const r=buildMatchReview([candidate('b','B'),candidate('a','A')],false)!;
    expect(r.labels.map(x=>[x.code,x.id])).toEqual([['K1','b'],['K2','a']]);
    expect(buildMatchReview([],false)).toBeNull();
    expect(buildMatchReview([candidate(),candidate()],false)).toBeNull();
    expect(buildMatchReview(Array.from({length:9},(_,i)=>candidate('r'+i)),false)).toBeNull();
  });
  it('unrecognized fields and missing criteria become unknown; never invented as positive matches',()=>{
    const c=candidate();
    c.kwaliteit=null;
    c.route.criteriaStatus=undefined;
    (c.route as any).kwalificatie='Private injection';
    const r=buildMatchReview([c],false)!;
    expect(r.rows[0].crmKwalificatie).toBe('onbekend');
    expect(Object.values(r.rows[0].criteria)).toEqual(Array(5).fill('onbekend'));
    expect(r.text).not.toContain('Private injection');
  });
});
