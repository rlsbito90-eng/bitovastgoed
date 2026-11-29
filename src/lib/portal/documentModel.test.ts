import {describe,it,expect} from 'vitest';
import {maakDocumentModel} from '../../../portal/documentModel';
const base={id:'fixture',revision:4,titel:'Testobject',regio:'Testregio',vastgoedtype:'Bedrijfspand',samenvatting:'Testomschrijving',vraagprijs:500000,jaarhuur:35000,oppervlakte:300,verhuursituatie:null,strategie:null};
const options={variant:'im' as const,mode:'concept' as const,datum:'2026-11-29'};
describe('Connect document projection',()=>{
 it('preserves released values and excludes internal extras and unproven calculations',()=>{
  const model=maakDocumentModel({...base,...{internalNote:'private',crmObjectId:'internal'}},options);
  expect(model.mode).toBe('concept');expect(model.revision).toBe(4);expect(model.kerncijfers.map(r=>r.label)).toEqual(['Vraagprijs','Jaarhuur','Oppervlakte']);
  expect(JSON.stringify(model)).not.toContain('private');expect(JSON.stringify(model)).not.toContain('crmObjectId');
  expect(model.kerncijfers[1].waarde).toContain('grondslag niet gespecificeerd');
 });
 it('rejects external IM; permits a released brochure',()=>{
  expect(()=>maakDocumentModel(base,{...options,mode:'vrijgegeven'})).toThrow('IM uitsluitend intern');
  expect(maakDocumentModel(base,{...options,variant:'brochure',mode:'vrijgegeven'}).variant).toBe('brochure');
 });
 it('omits absent values and rejects incomplete or invalid facts',()=>{
  expect(maakDocumentModel({...base,vraagprijs:null,jaarhuur:null,oppervlakte:null},options).kerncijfers).toEqual([]);
  expect(()=>maakDocumentModel({...base,titel:''},options)).toThrow();
  expect(()=>maakDocumentModel({...base,jaarhuur:-1},options)).toThrow();
 });
});
