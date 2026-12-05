import {describe,it,expect} from 'vitest';
import type {ObjectVastgoed} from '@/data/mock-data';
import {maakDossierVoorstellen} from './dossierVoorstellen';
const object={id:'a',titel:'SECRET INTERNAL TITLE',anoniem:true,publiekeNaam:'Bedrijfspand',publiekeRegio:'Randstad',plaats:'Secret city',type:'bedrijfshallen',vraagprijs:500000,huurinkomsten:35000,oppervlakteVvo:300,oppervlakteBvo:350,bouwjaar:1990,energielabelV2:'onbekend',aantalUnits:2,objectomschrijving:'SECRET description',verkoperNaam:'SECRET seller',interneOpmerkingen:'SECRET notes',marktwaardeIndicatie:700000} as ObjectVastgoed;
describe('read-only dossier suggestions',()=>{
 it('only offers allowlisted source values and never anonymous identifiers or internal notes',()=>{
  const p=maakDossierVoorstellen(object,'a','VVO');
  expect(JSON.stringify(p)).not.toMatch(/SECRET|Secret city|700000/);
  expect(p.kern.find(x=>x.veld==='oppervlakte')?.waarde).toBe(300);
  expect(p.kenmerken.find(x=>x.veld==='energielabel')).toBeUndefined();
  expect(p.kern.find(x=>x.veld==='jaarhuur')?.toelichting).toContain('niet automatisch contractueel');
 });
 it('never chooses an arbitrary area, guesses a price or reads a different object',()=>{
  expect(maakDossierVoorstellen(object,'a').kern.find(x=>x.veld==='oppervlakte')).toBeUndefined();
  expect(maakDossierVoorstellen({...object,vraagprijs:undefined},'a').kern.find(x=>x.veld==='vraagprijs')).toBeUndefined();
  expect(maakDossierVoorstellen(object,'b').kern).toEqual([]);
  expect(maakDossierVoorstellen({...object,isArchived:true},'a').kern).toEqual([]);
 });
});
