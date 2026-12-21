import { cleanup, fireEvent, render,screen,within,waitFor } from '@testing-library/react';
import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import PipelineV2Preview from './PipelineV2Preview';
const f=vi.hoisted(()=>({
 user:'v2-test-0',error:null as string|null,loading:false,
 setStage:vi.fn(),updateCandidate:vi.fn(),refresh:vi.fn(),write:false,transition:vi.fn(),
 objecten:[
 {id:'a',pipelineRevision:1,pipelineId:'p1',titel:'Object A',plaats:'Amsterdam',status:'beschikbaar',pipelineStageId:'s-bid',vraagprijs:100},
 {id:'b',pipelineRevision:0,pipelineId:'p1',titel:'Object B',plaats:'Tilburg',status:'beschikbaar',pipelineStageId:'s-lead'},
 {id:'c',titel:'Object C archief',status:'beschikbaar',isArchived:true,pipelineStageId:'s-bid'},
 {id:'h',titel:'Object H hold',status:'on_hold',pipelineStageId:'s-lead'},
 {id:'x',titel:'Object X onbekend',status:'beschikbaar',pipelineStageId:'unknown'},
 {id:'d',titel:'Object D verwijderd',softDeletedAt:'2026-01-01',pipelineStageId:'s-lead'},
 ],
 pipelineStages:[{id:'s-bid',pipelineId:'p1',slug:'biedingen_ontvangen',name:'Biedingen ontvangen',isLost:false,isWon:false},{id:'s-lead',pipelineId:'p1',slug:'lead',name:'Lead',isLost:false,isWon:false}],
 pipelineKandidaten:[
 {id:'k1',objectId:'a',relatieId:'r1',pipelineFase:'indicatieve_bieding'},
 {id:'k2',objectId:'b',relatieId:'r2',pipelineFase:'indicatieve_bieding'},
 {id:'k3',objectId:'c',relatieId:'r1',pipelineFase:'onderhandeling'},
 {id:'k4',objectId:'h',relatieId:'r2',pipelineFase:'match_gevonden'},
 {id:'k5',objectId:'d',relatieId:'r2',pipelineFase:'match_gevonden'},
 ],
 bids:[{id:'offer',objectId:'a',objectPipelineId:'k1',relatieId:'r1',status:'ontvangen',richting:'van_koper',offerType:'indicatief',bodKarakter:'indicatief'},{id:'archived-offer',objectId:'c',objectPipelineId:'k3',relatieId:'r1',status:'ontvangen',richting:'van_koper',offerType:'indicatief',bodKarakter:'indicatief',bedrag:100,bieddatum:'2026-01-02',createdAt:'2026-01-02T10:00:00Z'}]
}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:f.user}})}));
vi.mock('@/hooks/use-mobile',()=>({useIsMobile:()=>false}));
vi.mock('@/hooks/usePropertyTaxonomie',()=>({usePropertyTaxonomie:()=>({propertyTypes:[],dealTypes:[]})}));
vi.mock('@/hooks/useBiedingen',()=>({useBiedingen:()=>({items:f.bids,loading:f.loading,error:f.error,refresh:f.refresh})}));
vi.mock('@/hooks/useDataStore',()=>({useDataStore:()=>({...f,contactpersonen:[],loading:false,aiAttentionSourceReady:true,getRelatieById:(id:string)=>({id,bedrijfsnaam:id==='r1'?'Koper A':'Koper B'}),setObjectPipelineStage:f.setStage,updatePipelineKandidaat:f.updateCandidate})}));
vi.mock('@/lib/relatieNaam',()=>({getRelatieDropdownLabel:(r:{bedrijfsnaam:string})=>r.bedrijfsnaam}));
vi.mock('@/hooks/useUnifiedFeeReporting',()=>({useUnifiedFeeReporting:()=>({rows:[{objectId:'a',feeSource:'object',pipelineFee:20,objectForecastFeeReference:20},{objectId:'b',feeSource:'object',pipelineFee:10,objectForecastFeeReference:10}],loading:false,error:null,reload:vi.fn()})}));
vi.mock('@/hooks/usePipelineV2Settings',()=>({usePipelineV2Settings:()=>({settings:{revision:0,weights:{intake:5,matching:10,information:20,indication_viewing:30,bidding:50,intent_dd:70,agreement:90,notary:95},canEdit:false},setSettings:vi.fn(),reload:vi.fn()})}));
vi.mock('@/lib/pipeline/pipelineV2Repository',()=>({get PIPELINE_V2_WRITE_ENABLED(){return f.write},transitionPipeline:f.transition,savePipelineSettings:vi.fn()}));
let sequence=0;
beforeEach(()=>{f.user='v2-test-'+(++sequence);f.error=null;f.loading=false;f.write=false;f.transition.mockReset();f.setStage.mockClear();f.updateCandidate.mockClear();f.refresh.mockClear();});
afterEach(cleanup);
const choose=(value:string)=>fireEvent.change(screen.getByLabelText('Commerciële werkbak'),{target:{value}});
describe('V2 read-only review on actual board components',()=>{
 it('shows eight grouped active object columns; history / hold / review remain searchable',()=>{
  const {container}=render(<MemoryRouter><PipelineV2Preview kind="object"/></MemoryRouter>);
  expect(container.querySelectorAll('[data-pipeline-stage]')).toHaveLength(8);
  expect(within(screen.getByRole('region',{name:'Indicatie & bezichtiging'})).getByText('Object A')).toBeInTheDocument();
  expect(screen.queryByText('Object C archief')).not.toBeInTheDocument();
  choose('history');
  expect(screen.getByText('Object C archief')).toBeInTheDocument();
  expect(screen.getByText(/Laatste kopersbod: Koper A/)).toBeInTheDocument();
  expect(screen.getByText('1 open bieding(en) ter afsluitcontrole')).toBeInTheDocument();
  choose('hold');
  expect(screen.getByText('Object H hold')).toBeInTheDocument();
  choose('review');
  expect(screen.getByText('Object X onbekend')).toBeInTheDocument();
  expect(screen.queryByText('Object D verwijderd')).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('textbox',{name:'Zoek object…'}),{target:{value:'no match'}});
  expect(screen.queryByText('Object X onbekend')).not.toBeInTheDocument();
  expect(f.setStage).not.toHaveBeenCalled();
 });
 it('only places the exact linked indicative buyer into phase four; does not move on dragging or switching views',()=>{
  const {container}=render(<MemoryRouter><PipelineV2Preview kind="candidate"/></MemoryRouter>);
  expect(container.querySelectorAll('[data-pipeline-stage]')).toHaveLength(8);
  const card=within(screen.getByRole('region',{name:'Indicatief bod'})).getByText('Koper A').closest('article')!;
  expect(card).toHaveAttribute('draggable','false');
  fireEvent.dragStart(card);fireEvent.drop(screen.getByRole('region',{name:'Transactie'}));
  expect(card).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Lijstweergave'}));
  expect(screen.getByRole('region',{name:'V2-kandidatenpipeline'})).toHaveAttribute('data-pipeline-list','true');
  choose('review');
  expect(screen.getByText('Koper B')).toBeInTheDocument();
  expect(screen.queryByText('Koper A')).not.toBeInTheDocument();
  choose('history');
  expect(screen.getByText('Object C archief')).toBeInTheDocument();
  expect(f.updateCandidate).not.toHaveBeenCalled();
 });
 it('fails closed on unavailable bid evidence and provides retry',()=>{
  f.error='incomplete';
  render(<MemoryRouter><PipelineV2Preview kind="candidate"/></MemoryRouter>);
  expect(screen.getByRole('alert')).toHaveTextContent('Biedingsbron onvolledig');
  expect(screen.queryByText('Koper A')).not.toBeInTheDocument();
  choose('review');
  expect(screen.getByText('Koper A')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Opnieuw laden'}));
  expect(f.refresh).toHaveBeenCalledOnce();
 });
});

describe('A3 financial controls and gated exact phase change',()=>{
 it('shows compact amounts by object and approved weighting',()=>{
   render(<MemoryRouter><PipelineV2Preview kind="object"/></MemoryRouter>);
   expect(screen.getByLabelText('Financiële pipelineprognose')).toHaveTextContent('Potentiële courtage');
   expect(within(screen.getByRole('region',{name:'Indicatie & bezichtiging'})).getByLabelText('Financiën fase')).toHaveTextContent('30%');
   fireEvent.click(screen.getByRole('button',{name:'Pipelineweging'}));
   expect(screen.getByLabelText('Notarieel traject percentage')).toHaveValue(95);
 });
 it('requires explicit mobile phase and reason, never invokes legacy writers',async()=>{
   f.write=true;f.transition.mockResolvedValue({revision:2});
   render(<MemoryRouter><PipelineV2Preview kind="object"/></MemoryRouter>);
   fireEvent.change(screen.getByLabelText('Fase wijzigen · Object A'),{target:{value:'intake'}});
   expect(f.transition).not.toHaveBeenCalled();
   fireEvent.change(screen.getByLabelText('Mijlpaal'),{target:{value:'lead'}});
   fireEvent.change(screen.getByLabelText('Reden fasewijziging'),{target:{value:'Opnieuw beoordelen'}});
   fireEvent.click(screen.getByRole('button',{name:'Bevestig fase'}));
   await waitFor(()=>expect(f.transition).toHaveBeenCalledWith(expect.objectContaining({kind:'object',objectId:'a',entityId:'a',revision:1,target:'lead',reason:'Opnieuw beoordelen'})));
   expect(f.setStage).not.toHaveBeenCalled();
 });
});
