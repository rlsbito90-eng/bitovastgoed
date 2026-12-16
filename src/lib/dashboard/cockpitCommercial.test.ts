import {describe,it,expect} from 'vitest';
import {projectCockpitCommercial} from './cockpitCommercial';
import type {AandachtItem} from './aandacht';
import {bepaalLopendeTransacties} from './lopendeTransacties';
import fixture from './cockpitCommercial.fixture.json';
const a=(id:string,title:string):AandachtItem=>({objectId:id,titel:title,signaal:'open_bieding',label:'Open bieding',toelichting:'Privé broninformatie',volgendeActie:'Verkoper opvolgen',extraSignalen:0,overigeSignalen:[],dagenStil:null,beoordeling:{sleutel:'never export raw key',blokkade:false}});
const base={work:{achterstallig:[],doorgeschoven:[],vandaag:[]},attention:{items:[a(fixture.attention[0].id,'Voorbeeld A')],beheerst:[{item:a(fixture.attention[1].id,'Voorbeeld B'),mode:'wachten' as const,reviewOn:'2026-12-20',reason:'Reactie verkoper'}]},transactions:{items:[],totaal:0},validity:{items:[],ongeldigeRegistraties:0},fees:[],year:2026,context:()=>null,planDate:()=>null,party:()=>null};
describe('canonical commercial presentation',()=>{
 it('matches the Swift fixture and excludes managed attention from active count and omits raw review key',()=>{
  const result=projectCockpitCommercial(base);
  expect(result).toEqual(fixture);
  expect(JSON.stringify(result)).not.toContain('never export raw key');
  expect(JSON.stringify(result)).not.toContain('Privé broninformatie');
 });
 it('retains unknown sections rather than reporting false empty states',()=>{
  const result=projectCockpitCommercial({...base,work:null,attention:null,transactions:null,validity:{items:[],ongeldigeRegistraties:1},fees:null});
  expect(result.work).toBeNull();expect(result.attentionTotal).toBeNull();expect(result.bidValidityTotal).toBeNull();expect(result.monthlyFeeCents).toBeNull();
 });
 it('counts all canonical transactions, caps rows at three, refuses a truncated source',()=>{
  const objecten=Array.from({length:5},(_,i)=>({id:String(i),titel:'Object '+i,status:'beschikbaar'}));
  const kandidaten=objecten.map(o=>({id:o.id,objectId:o.id,relatieId:'r',pipelineFase:'onderhandeling'}));
  const all=bepaalLopendeTransacties({objecten,kandidaten},new Date('2026-12-17T10:00:00'),Infinity);
  const p=projectCockpitCommercial({...base,transactions:all});
  expect(p.transactionsTotal).toBe(5);expect(p.transactions).toHaveLength(3);expect(p.stageCounts).toEqual([{stage:'onderhandeling',count:5}]);
  expect(projectCockpitCommercial({...base,transactions:{...all,items:all.items.slice(0,3)}}).transactionsTotal).toBeNull();
 });
});
