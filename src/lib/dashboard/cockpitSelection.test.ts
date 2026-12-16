import {describe,it,expect} from 'vitest';
import {buildCanonicalCockpitSnapshot,selectCockpitWork,type CockpitSource,type CockpitCoverage} from './cockpitSelection';
import type {Taak,ObjectVastgoed} from '@/data/mock-data';
const time=new Date('2026-12-17T10:00:00+01:00');
const task={id:'t',titel:'Opvolgen',status:'open',prioriteit:'normaal',deadline:'2026-12-16'} as Taak;
const source:CockpitSource={objecten:[{id:'o',titel:'Object',status:'beschikbaar',vraagprijs:1000000,datumToegevoegd:'2026-12-16'} as ObjectVastgoed],deals:[],taken:[task],kandidaten:[],zoekprofielen:[],biedingen:[],contactMoments:[],planning:new Map([['t',{id:'t',planDatum:null,planTijd:null,planningBucket:'open',reminderMode:'none'}]]),relatieNaam:()=>null};
const coverage:CockpitCoverage={objecten:'klaar',taken:'klaar',deals:'klaar',kandidaten:'klaar',contactmomenten:'klaar',zoekprofielen:'klaar',biedingen:'klaar',planning:'klaar',fees:'klaar',reviews:'klaar'};
describe('canonical selection for both interfaces',()=>{
 it('runs shared rules and returns complete bounded sections',()=>{
  const result=buildCanonicalCockpitSnapshot(source,coverage,[],[],time,'own');
  expect(result.metrics.activeOfferCents).toBe(100000000);
  expect(result.metrics.overdueTasks).toBe(selectCockpitWork(source,time).achterstallig.length);
  expect(result.commercial.work?.[0].total).toBe(1);
  expect(result.commercial.transactionsTotal).toBe(0);
  expect(result.commercial.monthlyFeeCents).toEqual(Array(12).fill(0));
 });
 it('fails closed independently for missing source coverage and planning',()=>{
  const result=buildCanonicalCockpitSnapshot({...source,planning:new Map()}, {...coverage,contactmomenten:'onvolledig',fees:'onvolledig'},[],[],time,'own');
  expect(result.metrics.activeOfferCents).toBe(100000000);
  expect(result.metrics.overdueTasks).toBeNull();
  expect(result.commercial.attentionTotal).toBeNull();
  expect(result.commercial.transactionsTotal).toBeNull();
  expect(result.commercial.monthlyFeeCents).toBeNull();
 });
});
