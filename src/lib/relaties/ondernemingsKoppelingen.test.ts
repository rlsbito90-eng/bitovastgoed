import {describe,expect,it} from 'vitest';
import {maakPersoonsregister} from './ondernemingsKoppelingen';
import {normaliseerHandelsnamen} from './handelsnamen';
import type {Relatie,RelatieContactpersoon} from '@/data/mock-data';
const bedrijf=(id:string,bedrijfsnaam:string,handelsnamen?:string[])=>({id,bedrijfsnaam,handelsnamen} as Relatie);
const contact=(id:string,relatieId:string,naam:string,persoonId?:string,functie?:string):RelatieContactpersoon=>({id,relatieId,naam,persoonId,functie,isPrimair:true,decisionMaker:false});
describe('personenregister',()=>{
  it('toont per expliciete identiteit de afzonderlijke ondernemingen en functie',()=>{
    const r=maakPersoonsregister([
      contact('1','a','Voorbeeld','p','Directeur'),
      contact('2','b','Voorbeeld','p','Acquisitie'),
      contact('3','a','Voorbeeld','q'),
    ],[bedrijf('a','A'),bedrijf('b','B')]);
    expect(r).toHaveLength(2);
    expect(r.find(p=>p.sleutel==='persoon:p')?.verbindingen.map(v=>[v.relatie.id,v.contact.functie])).toEqual([['a','Directeur'],['b','Acquisitie']]);
    expect(r.find(p=>p.sleutel==='persoon:q')?.verbindingen).toHaveLength(1);
  });
  it('voegt nooit samen op naam en toont geen verwijderde onderneming',()=>{
    const r=maakPersoonsregister([contact('1','a','Naam'),contact('2','b','Naam'),contact('3','x','Naam','p')],[bedrijf('a','A'),bedrijf('b','B')]);
    expect(r.map(p=>p.sleutel)).toEqual(['contact:1','contact:2']);
  });
  it('bewaart naamvarianten bij dezelfde expliciete identiteit',()=>{
    const r=maakPersoonsregister([contact('1','a','A. Persoon','p'),contact('2','b','Voornaam Persoon','p')],[bedrijf('a','A'),bedrijf('b','B')]);
    expect(r[0].namen).toEqual(['A. Persoon','Voornaam Persoon']);
  });
});
describe('handelsnamen',()=>{
  it('verwijdert lege en dubbele handelsnamen en de hoofdnaam, zonder bedrijven samen te voegen',()=>{
    expect(normaliseerHandelsnamen(['  Handelsnaam  A ','HANDELSNAAM A','', 'Hoofd BV','Merk B'],'hoofd bv')).toEqual(['Handelsnaam A','Merk B']);
  });
  it('behoudt een expliciet lege lijst',()=>expect(normaliseerHandelsnamen([])).toEqual([]));
});
