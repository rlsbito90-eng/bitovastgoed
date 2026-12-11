import {describe,it,expect} from 'vitest';
import {brokerageDossierChoices,brokerageBidChoices,brokerageEligibleLinks} from './brokerageDossierChoices';
const id=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const relations=[{id:id(1),bedrijfsnaam:'Koper A',contactpersoon:''},{id:id(2),bedrijfsnaam:'Koper B',contactpersoon:''},{id:id(3),bedrijfsnaam:'Verwijderd',contactpersoon:'',softDeletedAt:'2026-12-10'}];
const objects=[{id:id(4),titel:'Object A',plaats:'Diemen'},{id:id(5),titel:'Object B',plaats:'Diemen'},{id:id(8),titel:'Oud',plaats:'Diemen',isArchived:true}];
const deals=[{id:id(6),objectId:id(4),relatieId:id(1),fase:'overeenkomst' as const},{id:id(7),objectId:id(5),relatieId:id(2),fase:'overeenkomst' as const},{id:id(9),objectId:id(4),relatieId:id(2),fase:'overeenkomst' as const,isArchived:true}];
const row={id:id(10),object_id:id(4),relatie_id:id(1),deal_id:id(6),bedrag:2500000,currency:'EUR',bieddatum:'2026-12-10',status:'ontvangen'};
describe('commercial choices from CRM dossiers',()=>{
 it('excludes deleted parties and unrelated or archived deals',()=>{
  const c=brokerageDossierChoices(relations,objects,deals as Parameters<typeof brokerageDossierChoices>[2]);
  expect(c.relations.map(x=>x.id)).toEqual([id(1),id(2)]);
  expect(c.choicesForObject(id(4)).deals.map(x=>x.id)).toEqual([id(6)]);
  expect(c.choicesForObject(id(8)).deals).toEqual([]);
 });
 it('validates exact object, EUR and unique bid rows; retains amount and relation',()=>{
  const c=brokerageDossierChoices(relations,objects,[]);
  const bids=brokerageBidChoices([row],id(4),c.relations);
  expect(bids[0]).toMatchObject({id:id(10),relationId:id(1),dealId:id(6),basisCents:250000000});
  expect(()=>brokerageBidChoices([{...row,object_id:id(5)}],id(4),c.relations)).toThrow();
  expect(()=>brokerageBidChoices([{...row,currency:'USD'}],id(4),c.relations)).toThrow();
  expect(()=>brokerageBidChoices([row,row],id(4),c.relations)).toThrow();
  expect(()=>brokerageBidChoices(Array.from({length:501},()=>row),id(4),c.relations)).toThrow();
 });
 it('filters buyer scope and incompatible bid/deal pair without restricting seller to buyer',()=>{
  const b=[{id:id(10),label:'Bod A',relationId:id(1),dealId:id(6)},{id:id(11),label:'Bod B',relationId:id(2),dealId:null}];
  const d=[{id:id(6),label:'Deal A',relationId:id(1)},{id:id(7),label:'Deal B',relationId:id(2)}];
  expect(brokerageEligibleLinks('koper',id(1),b,d,null,null).bids.map(x=>x.id)).toEqual([id(10)]);
  expect(brokerageEligibleLinks('koper','',b,d,null,null).deals).toEqual([]);
  expect(brokerageEligibleLinks('verkoper',id(3),b,d,id(10),null).deals.map(x=>x.id)).toEqual([id(6)]);
  expect(brokerageEligibleLinks('verkoper',id(3),b,d,null,id(7)).bids).toEqual([]);
 });
});
