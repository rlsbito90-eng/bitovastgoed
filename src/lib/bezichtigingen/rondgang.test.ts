import {describe,it,expect} from 'vitest';
import {maakRondgangWijziging,rondgangVan} from './rondgang';
import type {Bezoek} from './planning';
const bezoek={id:'v',status:'gepland',checklist_snapshot:[{key:'doel',label:'Doel'}],checklist_antwoorden:{},observaties:null,interesse:'onbekend',prijsverwachting_eur:null,bezwaren:null,aankoopvoorwaarden:null} as Bezoek;
describe('Rondgang',()=>{
 it('kan direct en zonder ingevulde checklist of prijs worden afgerond',()=>{
  const result=maakRondgangWijziging(bezoek,rondgangVan(bezoek),'afgerond');
  expect(result).toMatchObject({status:'afgerond',interesse:'onbekend',prijsverwachting_eur:null,checklist_antwoorden:{}});
 });
 it('maakt geen bod, fee of taak aan op basis van prijsverwachting',()=>{
  const result=maakRondgangWijziging(bezoek,{...rondgangVan(bezoek),prijs:'485000,50'},'afgerond');
  expect(result.prijsverwachting_eur).toBe(485000.5);
  expect(result).not.toHaveProperty('bieding');
  expect(result).not.toHaveProperty('fee_akkoord');
 });
 it('weigert ongeldige prijzen en checklistvelden',()=>{
  for(const prijs of ['-1','1e9','1.000,00'])expect(()=>maakRondgangWijziging(bezoek,{...rondgangVan(bezoek),prijs},'afgerond')).toThrow();
  expect(()=>maakRondgangWijziging(bezoek,{...rondgangVan(bezoek),antwoorden:{fake:'besproken'}},'afgerond')).toThrow();
 });
 it('valideert de optionele vervolgafspraak',()=>{
  expect(()=>maakRondgangWijziging(bezoek,{...rondgangVan(bezoek),vervolgactie:'Bellen'},'afgerond')).toThrow();
  expect(maakRondgangWijziging(bezoek,{...rondgangVan(bezoek),vervolgactie:' Bellen ',vervolgdatum:'2026-12-07'},'afgerond')).toMatchObject({vervolgactie:'Bellen',vervolgdatum:'2026-12-07'});
 });
 it('weigert wijzigingen aan afgeronde registraties',()=>{
  expect(()=>maakRondgangWijziging({...bezoek,status:'afgerond'},rondgangVan(bezoek),'gepland')).toThrow();
 });
});
