import {describe,it,expect} from 'vitest';
import type {ObjectVastgoed,ObjectFoto,ObjectDocument} from '@/data/mock-data';
import {maakStandaardConcept} from './standaardConcept';
const object={id:'a',anoniem:true,titel:'SECRET',publiekeNaam:'legacy name',publiekeRegio:'Limburg',plaats:'Secret city',adres:'Secret street',type:'bedrijfshallen',vraagprijs:500000,huurinkomsten:35000,oppervlakteVvo:300,oppervlakteBvo:350,objectomschrijving:'SECRET description',bouwjaar:1990} as ObjectVastgoed;
const foto=(id:string,cover:boolean):ObjectFoto=>({id,objectId:'a',storagePath:'secret',isHoofdfoto:cover,volgorde:cover?2:1,bijschrift:'SECRET'});
const photos=[foto('00000000-0000-4000-8000-000000000001',false),foto('00000000-0000-4000-8000-000000000002',true)];
const docs=[{id:'00000000-0000-4000-8000-000000000003',objectId:'a',documenttype:'informatiememorandum',bestandsnaam:'IM.pdf',mimeType:'application/pdf',vertrouwelijk:false} as ObjectDocument];
describe('standard publication draft',()=>{
 it('prefills safe fields, generates title and keeps review and location controls',()=>{
  const d=maakStandaardConcept(object,'a',photos,docs);
  expect(d.inhoud.titel).toBe('Bedrijfspand – Limburg');expect(d.inhoud.oppervlakte).toBe(300);expect(d.kenmerken.oppervlakteType).toBe('VVO');expect(d.kenmerken.rendementsbasisBevestigd).toBe(false);expect(d.inhoud.samenvatting).toBe('');expect(d.kenmerken.adres).toBeNull();expect(JSON.stringify(d)).not.toMatch(/SECRET|Secret|legacy name/);
  expect(d.mediaVoorselectie).toHaveLength(2);expect(d.mediaVoorselectie[1].hoofdfoto).toBe(true);
  expect(maakStandaardConcept(object,'a',[],[],'verborgen').inhoud.titel).toBe('Bedrijfspand');
 });
 it('never uses another object or guesses a price condition',()=>{
  expect(()=>maakStandaardConcept(object,'b',[],[])).toThrow();
  expect(maakStandaardConcept(object,'a',[],[]).kenmerken.prijsconditie).toBeNull();
 });
});
