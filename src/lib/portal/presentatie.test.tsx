import {describe,it,expect,vi} from 'vitest';
import {render,screen,within,fireEvent,waitFor} from '@testing-library/react';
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
 it('places the approved brochure before the description and links only to existing sections',()=>{
  render(<PropositiePresentatie inhoud={inhoud} brochureAction={<button>Download voorbeeld</button>} commercialActions={<button>Reageer voorbeeld</button>}/>);
  const nav=screen.getByRole('navigation',{name:'Navigatie binnen propositie'});
  for(const name of ['Objectinformatie','Brochure','Reageren','Objectdossier']){
   const href=within(nav).getByRole('link',{name,exact:true}).getAttribute('href');
   expect(href?.startsWith('#')).toBe(true);
   expect(document.getElementById(href!.slice(1))).not.toBeNull();
  }
  const brochure=screen.getByRole('region',{name:'Brochure',exact:true});
  const dossier=screen.getByRole('region',{name:'Objectdossier',exact:true});
  const actions=screen.getByRole('region',{name:'Reageren op deze propositie'});
  expect(brochure.compareDocumentPosition(screen.getByRole('heading',{name:'Objectomschrijving'}))&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(actions.compareDocumentPosition(dossier)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 });
 it('does not advertise a missing brochure or add commercial controls to internal preview',()=>{
  render(<PropositiePresentatie inhoud={inhoud} commercialActions={<button>Reageer voorbeeld</button>}/>);
  expect(screen.queryByRole('link',{name:'Brochure',exact:true})).toBeNull();
  expect(screen.queryByRole('region',{name:'Brochure',exact:true})).toBeNull();
 });
 it('groups only released media and does not request bytes until the document is selected',async()=>{
  const plan={id:'00000000-0000-4000-8000-000000000002',type:'plattegrond',titel:'Begane grond',mime:'application/pdf',bytes:12};
  const document={id:'00000000-0000-4000-8000-000000000003',type:'document',titel:'Vrijgegeven dossierstuk',mime:'application/pdf',bytes:14};
  const presentation=projectPresentatie({media:[plan,document]});
  const load=vi.fn(async()=>new Blob(['wrong'],{type:'application/pdf'}));
  render(<PropositiePresentatie inhoud={inhoud} presentatie={presentation} loadMedia={load}/>);
  const dossier=screen.getByRole('region',{name:'Objectdossier'});
  expect(within(dossier).getByRole('heading',{name:'Plattegronden (1)'})).toBeTruthy();
  expect(within(dossier).getByRole('heading',{name:'Documenten (1)'})).toBeTruthy();
  expect(load).not.toHaveBeenCalled();
  fireEvent.click(within(dossier).getByRole('button',{name:/Begane grond/}));
  await waitFor(()=>expect(load).toHaveBeenCalledWith(plan,expect.any(AbortSignal)));
  expect(await within(dossier).findByRole('alert')).toBeTruthy();
  expect(within(dossier).queryByRole('link',{name:'PDF downloaden'})).toBeNull();
 });

});
