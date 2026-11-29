import {describe,it,expect} from 'vitest';
import {render,screen} from '@testing-library/react';
import {projectPresentatie} from '../../../portal/presentatie';
import PropositiePresentatie from '../../../portal/PropositiePresentatie';
const inhoud={titel:'Testobject',regio:'Testregio',vastgoedtype:'Bedrijfspand',samenvatting:'Testomschrijving',vraagprijs:500000,jaarhuur:30000,oppervlakte:450,verhuursituatie:null,strategie:null};
const media={id:'00000000-0000-4000-8000-000000000001',type:'foto',titel:'Gevel',mime:'image/jpeg',bytes:1024};
describe('released presentation',()=>{
 it('projects only allowed metadata and rejects external file formats',()=>{
  const p=projectPresentatie({oppervlakteType:'VVO',media:[{...media,url:'https://internal.invalid',storagePath:'private'}]});
  expect(p?.media[0]).toEqual(media);
  expect(()=>projectPresentatie({media:[{...media,mime:'image/svg+xml'}]})).toThrow();
  expect(()=>projectPresentatie({media:[media,media]})).toThrow();
  expect(()=>projectPresentatie({peildatum:'2026-02-31'})).toThrow();
 });
 it('does not guess basis or display invented photos',()=>{
  render(<PropositiePresentatie inhoud={inhoud}/>);
  expect(screen.getByText('Huurgrondslag niet gespecificeerd')).toBeTruthy();
  expect(screen.getByText('Meetsoort niet gespecificeerd')).toBeTruthy();
  expect(screen.getByText('Er is geen beeldmateriaal of documentatie vrijgegeven.')).toBeTruthy();
  expect(screen.queryByRole('img')).toBeNull();
 });
 it('shows only released facts and media metadata',()=>{
  render(<PropositiePresentatie inhoud={inhoud} presentatie={projectPresentatie({oppervlakteType:'VVO',huurgrondslag:'contractueel',prijsconditie:'k.k.',media:[media]})}/>);
  expect(screen.getByText('contractueel')).toBeTruthy();expect(screen.getByText('k.k.')).toBeTruthy();
  expect(screen.getByRole('button',{name:/Gevel/})).toBeTruthy();
  expect(screen.queryByRole('img')).toBeNull();
 });
});
