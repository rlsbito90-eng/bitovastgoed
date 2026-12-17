import {describe,it,expect} from 'vitest';
import {buildCanonicalCockpitSnapshot,canonicalReviewCapabilities,prepareCanonicalCockpitReview,selectCockpitWork,type CockpitSource,type CockpitCoverage} from './cockpitSelection';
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

describe('private review preparation for native',()=>{
 const eligible={...source,taken:[],planning:new Map(),objecten:[{...source.objecten[0],datumToegevoegd:'2026-11-01'}]};
 it('returns a capability only for an active eligible item and rechecks the full source',()=>{
  const [cap]=canonicalReviewCapabilities(eligible,coverage,[],time);
  expect(cap.objectId).toBe('o');expect(cap.actions).toEqual(['wachten','uitgesteld']);
  const request={objectId:cap.objectId,sleutel:cap.sleutel,mode:'wachten' as const,reviewOn:'2026-12-20',reason:' Reactie verkoper '};
  const saved=prepareCanonicalCockpitReview(eligible,coverage,[],request,time);
  expect(saved.reason).toBe('Reactie verkoper');
  expect(canonicalReviewCapabilities(eligible,coverage,[saved],time)[0].actions).toEqual(['heropenen']);
  expect(prepareCanonicalCockpitReview(eligible,coverage,[saved],{...saved,mode:'heropenen',reason:'',reviewOn:null},time).mode).toBe('heropenen');
  expect(()=>prepareCanonicalCockpitReview(eligible,coverage,[],{...request,sleutel:'old'},time)).toThrow();
  expect(()=>prepareCanonicalCockpitReview(eligible,{...coverage,contactmomenten:'onvolledig'},[],request,time)).toThrow();
  expect(()=>prepareCanonicalCockpitReview(eligible,coverage,[saved],request,time)).toThrow();
 });
 it('never issues a capability for overdue work or missing planning',()=>{
  expect(canonicalReviewCapabilities({...source,taken:[{...task,objectId:'o'}]},coverage,[],time)).toEqual([]);
  expect(canonicalReviewCapabilities(source,coverage,[],time)).toHaveLength(1); // unrelated task must not block this dossier
  expect(()=>canonicalReviewCapabilities({...source,planning:new Map()},coverage,[],time)).toThrow();
 });
});
