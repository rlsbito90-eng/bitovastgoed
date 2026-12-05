import {describe,it,expect} from 'vitest';
import {amsterdamNaarIso,amsterdamInvoer,maakPlanning,filterBezoeken,type Bezoek,type KandidaatOptie} from './planning';
const kandidaat:KandidaatOptie={id:'k1',objectId:'o1',objectNaam:'Testobject',relatieNaam:'Testrelatie',fase:'interesse_ontvangen',feeAkkoord:false};
describe('Bezichtiging plannen',()=>{
 it('gebruikt Amsterdam winter- en zomertijd onafhankelijk van browserzone',()=>{
  expect(amsterdamNaarIso('2026-12-05T10:00')).toBe('2026-12-05T09:00:00.000Z');
  expect(amsterdamNaarIso('2026-07-05T10:00')).toBe('2026-07-05T08:00:00.000Z');
  expect(amsterdamInvoer('2026-07-05T08:00:00Z')).toBe('2026-07-05T10:00');
 });
 it('weigert ongeldige en dubbelzinnige lokale tijden',()=>{
  for(const tijd of ['2026-03-29T02:30','2026-10-25T02:30','2026-02-30T10:00','']) expect(()=>amsterdamNaarIso(tijd)).toThrow();
 });
 it('maakt een snapshot en zet geen bieding of fee',()=>{
  const plan=maakPlanning('v1',kandidaat,'transformatie','2026-12-05T10:00','  Kennismaken ');
  expect(plan.doel).toBe('Kennismaken');
  expect(plan.checklist_snapshot.some(x=>x.key==='gdv')).toBe(true);
  expect(plan).not.toHaveProperty('fee_akkoord');
  expect(plan).not.toHaveProperty('pipeline_fase');
 });
 it('weigert afgesloten kandidaten',()=>{
  expect(()=>maakPlanning('v1',{...kandidaat,fase:'afgevallen'},'transformatie','2026-12-05T10:00','')).toThrow();
 });
 it('scheidt verlopen afspraken van aankomende en historie',()=>{
  const rows=[{id:'a',status:'gepland',gepland_op:'2026-12-05T09:00:00Z'},{id:'b',status:'gepland',gepland_op:'2026-12-06T09:00:00Z'},{id:'c',status:'afgerond',gepland_op:'2026-12-05T08:00:00Z'},{id:'d',status:'in_uitvoering',gepland_op:'2026-12-05T10:00:00Z'}] as Bezoek[];
  const now='2026-12-05T10:00:00Z';
  expect(filterBezoeken(rows,'aankomend',now).map(x=>x.id)).toEqual(['b']);
  expect(filterBezoeken(rows,'aandacht',now).map(x=>x.id)).toEqual(['a','d']);
  expect(filterBezoeken(rows,'historie',now).map(x=>x.id)).toEqual(['c']);
 });
});
