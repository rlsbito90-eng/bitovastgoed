import {describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import PublicatieBeheer from './PublicatieBeheer';
import type {PublicatieConcept} from '@/lib/portal/publicatieSnapshot';
const concept:PublicatieConcept={id:'p',objectId:'internal',revision:3,status:'concept',niveau:'besloten',inhoud:{titel:'Testobject',regio:'Brabant',vastgoedtype:'Bedrijfspand',samenvatting:'Test',vraagprijs:500000,jaarhuur:null,oppervlakte:null,verhuursituatie:null,strategie:null},teaser:null,relatieMachtigingen:[],accountMachtigingen:[],verkoperToestemmingVersie:'v1'};
function setup(patch:Partial<PublicatieConcept>={}){
 const onOpslaan=vi.fn(async()=>({ok:true}));const onStatus=vi.fn(async()=>({ok:true}));
 render(<PublicatieBeheer concept={{...concept,...patch}} relatieOpties={[{id:'r',label:'Test relatie'}]} accountOpties={[{id:'a',label:'Test account'}]} onOpslaan={onOpslaan} onStatus={onStatus}/>);
 return {onOpslaan,onStatus};
}
const openPanel=(name:RegExp)=>fireEvent.click(screen.getByRole('button',{name}));
describe('publicatiebeheer',()=>{
 it('starts with collapsed panels, preserves edits across panels and preview, and saves once',async()=>{
  const {onOpslaan,onStatus}=setup();
  const content=screen.getByRole('button',{name:/^Objectpresentatie/});
  const audience=screen.getByRole('button',{name:/^Zichtbaarheid en doelgroep/});
  expect(content).toHaveAttribute('aria-expanded','false');
  expect(audience).toHaveAttribute('aria-expanded','false');
  expect(screen.getByLabelText('titel')).not.toBeVisible();
  fireEvent.click(content);
  fireEvent.change(screen.getByLabelText('titel'),{target:{value:'Gewijzigde titel'}});
  fireEvent.click(audience);
  expect(content).toHaveAttribute('aria-expanded','false');
  expect(audience).toHaveAttribute('aria-expanded','true');
  fireEvent.change(screen.getByLabelText('Publicatieniveau'),{target:{value:'geselecteerd'}});
  fireEvent.click(screen.getByLabelText('Test relatie'));
  fireEvent.click(screen.getByRole('button',{name:'Externe preview'}));
  expect(screen.getByText('Gewijzigde titel')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Bewerken'}));
  expect(audience).toHaveAttribute('aria-expanded','true');
  expect(screen.getByLabelText('Test relatie')).toBeChecked();
  fireEvent.click(content);
  expect(screen.getByLabelText('titel')).toHaveValue('Gewijzigde titel');
  fireEvent.click(screen.getByRole('button',{name:'Concept opslaan'}));
  await waitFor(()=>expect(onOpslaan).toHaveBeenCalledTimes(1));
  expect(onOpslaan).toHaveBeenCalledWith(expect.objectContaining({wijzigingen:expect.objectContaining({niveau:'geselecteerd',relatieMachtigingen:['r'],inhoud:expect.objectContaining({titel:'Gewijzigde titel'})})}));
  expect(onStatus).not.toHaveBeenCalled();
 });
 it('requires explicit preview confirmation before sending publication command',async()=>{
  const {onStatus}=setup();fireEvent.click(screen.getByRole('button',{name:'Publicatie beoordelen'}));
  expect(onStatus).not.toHaveBeenCalled();
  expect(screen.getByText('Testobject')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Publicatie bevestigen'}));
  await waitFor(()=>expect(onStatus).toHaveBeenCalledWith({id:'p',expectedRevision:3,actie:'publiceren'}));
 });
 it('allows manual relation selection, saves concept without publishing',async()=>{
  const {onOpslaan,onStatus}=setup();openPanel(/^Zichtbaarheid en doelgroep/);fireEvent.change(screen.getByLabelText('Publicatieniveau'),{target:{value:'geselecteerd'}});
  fireEvent.click(screen.getByLabelText('Test relatie'));
  expect((screen.getByRole('button',{name:'Publicatie beoordelen'}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'Concept opslaan'}));
  await waitFor(()=>expect(onOpslaan).toHaveBeenCalledWith(expect.objectContaining({expectedRevision:3,wijzigingen:expect.objectContaining({niveau:'geselecteerd',relatieMachtigingen:['r'],accountMachtigingen:[]})})));
  expect(onStatus).not.toHaveBeenCalled();
 });
 it('saves changed facts and core together with no separate save button',async()=>{
  const onOpslaanGeheel=vi.fn(async()=>({ok:true}));const onOpslaan=vi.fn(async()=>({ok:true}));const onStatus=vi.fn(async()=>({ok:true}));
  const kenmerken={oppervlakteType:null,huurgrondslag:null,prijsconditie:null,peildatum:null,adres:null,bouwjaar:null,energielabel:null,aantalEenheden:null,bestemming:null,vergunningstatus:null,transactievoorwaarden:null,rendementsbasisBevestigd:false};
  render(<PublicatieBeheer concept={concept} kenmerken={kenmerken} mediaSelectie={[]} mediaOpties={[]} relatieOpties={[]} accountOpties={[]} onOpslaan={onOpslaan} onOpslaanGeheel={onOpslaanGeheel} onStatus={onStatus}/>);
  openPanel(/^Objectpresentatie/);
  fireEvent.change(screen.getByLabelText('titel'),{target:{value:'Nieuwe titel'}});
  fireEvent.change(screen.getByLabelText('vergunningstatus'),{target:{value:'Niet vergund'}});
  expect(screen.queryByRole('button',{name:'Kenmerken opslaan'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Concept opslaan'}));
  await waitFor(()=>expect(onOpslaanGeheel).toHaveBeenCalledWith(expect.objectContaining({expectedRevision:3,wijzigingen:expect.objectContaining({inhoud:expect.objectContaining({titel:'Nieuwe titel'})}),kenmerken:expect.objectContaining({vergunningstatus:'Niet vergund'})})));
  expect(onOpslaan).not.toHaveBeenCalled();expect(onStatus).not.toHaveBeenCalled();
 });
 it('requires review of a persisted preselection even without other edits',async()=>{
  const onOpslaanGeheel=vi.fn(async()=>({ok:true}));
  const kenmerken={oppervlakteType:null,huurgrondslag:null,prijsconditie:null,peildatum:null,adres:null,bouwjaar:null,energielabel:null,aantalEenheden:null,bestemming:null,vergunningstatus:null,transactievoorwaarden:null,rendementsbasisBevestigd:false};
  const selected={bron:'foto' as const,bronId:'00000000-0000-4000-8000-000000000001',type:'foto' as const,titel:'Objectfoto 1',hoofdfoto:true};
  render(<PublicatieBeheer concept={concept} kenmerken={kenmerken} mediaSelectie={[]} mediaVoorselectie={[selected]} mediaOpties={[{bron:'foto',bronId:selected.bronId,type:'foto',label:'Foto',vertrouwelijk:false}]} relatieOpties={[]} accountOpties={[]} onOpslaan={vi.fn()} onOpslaanGeheel={onOpslaanGeheel} onStatus={vi.fn()}/>);
  expect((screen.getByRole('button',{name:'Publicatie beoordelen'}) as HTMLButtonElement).disabled).toBe(true);
  openPanel(/^Beeldmateriaal en documenten/);
  fireEvent.click(screen.getByLabelText('Ik heb de geselecteerde bestanden en externe titels inhoudelijk gecontroleerd.'));
  fireEvent.click(screen.getByRole('button',{name:'Concept opslaan'}));
  await waitFor(()=>expect(onOpslaanGeheel).toHaveBeenCalledWith(expect.objectContaining({media:{selectie:[selected],beoordeeld:true}})));
 });
 it('persists independent agreement switches in the combined save',async()=>{
  const onOpslaanGeheel=vi.fn(async()=>({ok:true}));
  const kenmerken={oppervlakteType:null,huurgrondslag:null,prijsconditie:null,peildatum:null,adres:null,bouwjaar:null,energielabel:null,aantalEenheden:null,bestemming:null,vergunningstatus:null,transactievoorwaarden:null,rendementsbasisBevestigd:false};
  render(<PublicatieBeheer concept={concept} kenmerken={kenmerken} voorwaarden={{nda:{vereist:false,tekst:''},koperfee:{vereist:true,tekst:'',voor:['bod']}}} mediaSelectie={[]} mediaOpties={[]} relatieOpties={[]} accountOpties={[]} onOpslaan={vi.fn()} onOpslaanGeheel={onOpslaanGeheel} onStatus={vi.fn()}/>);
  openPanel(/^Commerciële voorwaarden/);
  expect(screen.getByRole('switch',{name:'NDA vereist'}).getAttribute('aria-checked')).toBe('false');
  expect((screen.getByRole('button',{name:'Publicatie beoordelen'}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('switch',{name:'Feebevestiging koper vereist'}));
  fireEvent.click(screen.getByRole('button',{name:'Concept opslaan'}));
  await waitFor(()=>expect(onOpslaanGeheel).toHaveBeenCalledWith(expect.objectContaining({voorwaarden:{nda:{vereist:false,tekst:''},koperfee:{vereist:false,tekst:'',voor:['bod']}}})));
 });
 it('sends the exact reviewed object terms revision and blocks after a local fee change',async()=>{
  const publicationId='20000000-0000-4000-8000-000000000001',objectId='20000000-0000-4000-8000-000000000002';
  const onStatus=vi.fn(async()=>({ok:true}));
  const client=vi.fn(async()=>({publicationId,objectId,publicationRevision:3,available:[{key:'buyer_fee_nl',version:1}],config:{revision:7,selection:{clauses:[],fee:{vereist:true as const,percentageBp:200,voor:['bod' as const]}},sources:[{key:'buyer_fee_nl',releaseId:'20000000-0000-4000-8000-000000000003',version:1}],nda:null,fee:'Synthetic fee',reviewed:true}}));
  render(<PublicatieBeheer concept={{...concept,id:publicationId,objectId}} versionedClient={client} relatieOpties={[]} accountOpties={[]} onOpslaan={vi.fn()} onStatus={onStatus}/>);
  const review=screen.getByRole('button',{name:'Publicatie beoordelen'}) as HTMLButtonElement;
  expect(review).toBeDisabled();
  expect(client).not.toHaveBeenCalled();
  openPanel(/^Commerciële voorwaarden/);
  await waitFor(()=>expect(review.disabled).toBe(false));
  expect(client).toHaveBeenCalledTimes(1);
  openPanel(/^Objectpresentatie/);
  openPanel(/^Commerciële voorwaarden/);
  expect(client).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button',{name:'1,5%'}));
  await waitFor(()=>expect(review.disabled).toBe(true));
  fireEvent.click(screen.getByRole('button',{name:'Wijzigingen verwerpen'}));
  await waitFor(()=>expect(review.disabled).toBe(false));
  fireEvent.click(review);
  fireEvent.click(screen.getByRole('button',{name:'Publicatie bevestigen'}));
  await waitFor(()=>expect(onStatus).toHaveBeenCalledWith({id:publicationId,expectedRevision:3,expectedConfigRevision:7,actie:'publiceren'}));
 });
 it('blocks publication when consent missing',()=>{
  setup({verkoperToestemmingVersie:null});
  expect((screen.getByRole('button',{name:'Publicatie beoordelen'}) as HTMLButtonElement).disabled).toBe(true);
 });
 it('blocks reviewed publication without selected recipients and explains the blocker',()=>{
  const {onStatus}=setup({niveau:'geselecteerd',relatieMachtigingen:[]});
  openPanel(/^Publicatiecontrole/);
  expect(screen.getByText('Selecteer beschikbare ontvangers')).toBeVisible();
  expect(screen.getByRole('button',{name:'Publicatie beoordelen'})).toBeDisabled();
  expect(onStatus).not.toHaveBeenCalled();
 });
 it('rechecks consent and recipients before sending an already reviewed release',()=>{
  const onStatus=vi.fn(async()=>({ok:true}));const onOpslaan=vi.fn(async()=>({ok:true}));
  const props={relatieOpties:[{id:'r',label:'Test relatie'}],accountOpties:[],onOpslaan,onStatus};
  const scoped={...concept,niveau:'geselecteerd' as const,relatieMachtigingen:['r']};
  const {rerender}=render(<PublicatieBeheer {...props} concept={scoped}/>);
  fireEvent.click(screen.getByRole('button',{name:'Publicatie beoordelen'}));
  rerender(<PublicatieBeheer {...props} concept={{...scoped,verkoperToestemmingVersie:null}} relatieOpties={[]}/>);
  expect(screen.getByRole('button',{name:'Publicatie bevestigen'})).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'Publicatie bevestigen'}));
  expect(onStatus).not.toHaveBeenCalled();
 });

});
