import {describe,it,expect} from 'vitest';
import {buildScenarioAnalysis,buildNegotiationAnalysis} from '@/lib/bitoAi/analysisContext';
import {buildProactiveContext} from '@/lib/bitoAi/proactiveContext';
import type {ComputedOutputs} from '@/lib/vastgoedrekenen/types';
import type {BiedboekTraject} from '@/lib/biedingen/offerBook';
import type {AandachtOverzicht} from '@/lib/dashboard/aandacht';
const outputs={totalInvestment:1100000,correctedAnnualRent:90000,assessmentType:'exploitatie',barPurchasePrice:9,leadingMaxBasis:'huur',leadingMaxValue:990000,inputReliability:'laag',scoreAttentionPoints:['secret address'],warnings:['secret note'],saleHasInput:false,residual:null} as unknown as ComputedOutputs;
describe('deal and proactive analysis projections',()=>{
 it('passes actual model outputs, marks dirty state and excludes sensitive source fields',()=>{
  const s={asking_price:1000000,purchase_price:950000,name:'Secret scenario',id:'secret id'};
  const t=buildScenarioAnalysis(s,outputs,true)!;
  expect(t).toContain('"niet_opgeslagen_scenario"');
  expect(t).toContain('"leidendeMaximaleKoopsom": 990000');
  expect(t).toContain('"gereedheid": "indicatief"');
  expect(t).not.toContain('secret');
  expect(t).not.toContain('Secret');
  expect(buildScenarioAnalysis({}, {...outputs,totalInvestment:0,correctedAnnualRent:0},false)).toBeNull();
 });
 it('does not disclose free text or infer unknown currency/conditions',()=>{
  const b={bedrag:325000,currency:'EUR',status:'ontvangen',richting:'van_koper',financieringsvoorbehoud:'onbekend',ddVoorbehoud:'ja',notities:'secret note',id:'secret id',extraVoorwaarden:[{type:'vergunning',karakter:'voorbehoud',toelichting:'secret condition'}]};
  const t={fase:'wacht_op_verkoper',isOpen:true,laatste:b,laatsteKopersbod:b,laatsteVerkopersvoorstel:{...b,currency:'unknown secret',bedrag:123456}} as unknown as BiedboekTraject;
  const r=buildNegotiationAnalysis(t,399000)!;
  expect(r).toContain('325000');
  expect(r).toContain('vergunning');
  expect(r).not.toContain('secret');
  expect(r).not.toContain('123456');
  expect(buildNegotiationAnalysis({...t,isOpen:false})).toBeNull();
 });
 it('keeps canonical order; excludes on hold and names, links, task details',()=>{
  const one={objectId:'private-id',titel:'Private name',label:'Private label',volgendeActie:'Private action',signaal:'open_bieding',extraSignalen:0,dagenStil:4};
  const overview={items:[one,{...one,objectId:'other-id',signaal:'geen_kandidaat'}, {...one,signaal:'on_hold'}],onHold:[{...one,signaal:'on_hold'}]} as unknown as AandachtOverzicht;
  const work={achterstallig:[{titel:'Private task'} as any],doorgeschoven:[],vandaag:[]};
  const r=buildProactiveContext(overview,work);
  expect(r.total).toBe(2); expect(r.labels.map(x=>x.id)).toEqual(['private-id','other-id']);
  expect(r.text).toContain('"achterstallig": 1'); expect(r.text).toContain('"S1"');
  expect(r.text).not.toMatch(/Private|private-id|other-id/);
  expect(buildProactiveContext({items:[],onHold:overview.onHold},{achterstallig:[],doorgeschoven:[],vandaag:[]}).text).toBeNull();
 });
});
