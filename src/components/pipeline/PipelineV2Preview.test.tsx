import { cleanup, fireEvent, render,screen,within,waitFor } from '@testing-library/react';
import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import PipelineV2Preview from './PipelineV2Preview';
import {formatPipelineAmount} from './PipelineFinanceSummary';
const f=vi.hoisted(()=>({
 user:'v2-test-0',mobile:false,error:null as string|null,loading:false,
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
vi.mock('@/lib/pipeline/pipelineV2TransitionReview',()=>({get PIPELINE_V2_WRITE_ENABLED(){return f.write},transitionPipeline:f.transition}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:f.user}})}));
vi.mock('@/hooks/use-mobile',()=>({useIsMobile:()=>f.mobile}));
vi.mock('@/hooks/usePropertyTaxonomie',()=>({usePropertyTaxonomie:()=>({propertyTypes:[],dealTypes:[]})}));
vi.mock('@/hooks/useBiedingen',()=>({useBiedingen:()=>({items:f.bids,loading:f.loading,error:f.error,refresh:f.refresh})}));
vi.mock('@/hooks/useDataStore',()=>({useDataStore:()=>({...f,contactpersonen:[],loading:false,aiAttentionSourceReady:true,getRelatieById:(id:string)=>({id,bedrijfsnaam:id==='r1'?'Koper A':'Koper B'}),setObjectPipelineStage:f.setStage,updatePipelineKandidaat:f.updateCandidate})}));
vi.mock('@/lib/relatieNaam',()=>({getRelatieDropdownLabel:(r:{bedrijfsnaam:string})=>r.bedrijfsnaam}));
vi.mock('@/hooks/usePipelineFeeReporting',()=>({usePipelineFeeReporting:()=>({rows:[{objectId:'a',feeSource:'object',pipelineFee:20,objectForecastFeeReference:20},{objectId:'b',feeSource:'object',pipelineFee:10,objectForecastFeeReference:10}],loading:false,error:null,reload:vi.fn()})}));
let sequence=0;
beforeEach(()=>{f.user='v2-test-'+(++sequence);f.mobile=false;f.error=null;f.loading=false;f.write=false;f.transition.mockReset();f.setStage.mockClear();f.updateCandidate.mockClear();f.refresh.mockClear();});
afterEach(cleanup);
const choose=(value:string)=>fireEvent.change(screen.getByLabelText('Commerciële werkbak'),{target:{value}});
describe('V2 read-only review on actual board components',()=>{
 it('keeps canonical step numbers when empty phases are hidden',()=>{
  const {container}=render(<MemoryRouter><PipelineV2Preview kind="object"/></MemoryRouter>);
  expect(screen.getByRole('heading',{name:'1. Intake & voorbereiding'})).toBeInTheDocument();
  expect(screen.getByRole('heading',{name:'8. Notarieel traject'})).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Filters en sorteren'}));
  fireEvent.change(screen.getByLabelText('Lege fasen'),{target:{value:'hide'}});
  fireEvent.click(screen.getByRole('button',{name:'Toepassen'}));
  expect(container.querySelectorAll('[data-pipeline-stage]')).toHaveLength(2);
  expect(screen.getByRole('heading',{name:'1. Intake & voorbereiding'})).toBeInTheDocument();
  expect(screen.getByRole('heading',{name:'4. Indicatie & bezichtiging'})).toBeInTheDocument();
  expect(screen.queryByRole('heading',{name:'2. Matching & benadering'})).not.toBeInTheDocument();
 });
 it('shows eight grouped active object columns; history / hold / review remain searchable',()=>{
  const {container}=render(<MemoryRouter><PipelineV2Preview kind="object"/></MemoryRouter>);
  expect(container.querySelectorAll('[data-pipeline-stage]')).toHaveLength(8);
  expect(within(screen.getByRole('region',{name:'4. Indicatie & bezichtiging'})).getByText('Object A')).toBeInTheDocument();
  const card=screen.getByText('Object A').closest('article')!;
  expect(within(card).getByLabelText('Potentiële courtage object')).toHaveTextContent(/€\s*20/);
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
  const card=within(screen.getByRole('region',{name:'4. Indicatief bod'})).getByText('Koper A').closest('article')!;
  expect(card).toHaveAttribute('draggable','false');
  expect(within(card).queryByLabelText('Potentiële courtage object')).not.toBeInTheDocument();
  fireEvent.dragStart(card);fireEvent.drop(screen.getByRole('region',{name:'8. Transactie'}));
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

describe('Phone phase paging controls',()=>{
 it('moves the view and workbak into the filter sheet and keeps history accessible',()=>{
   f.mobile=true;
   render(<MemoryRouter><PipelineV2Preview kind="object"/></MemoryRouter>);
   expect(screen.queryByLabelText('Ga naar fase')).not.toBeInTheDocument();
   expect(screen.queryByRole('button',{name:'Lijstweergave'})).not.toBeInTheDocument();
   expect(screen.queryByLabelText('Commerciële werkbak')).not.toBeInTheDocument();
   fireEvent.click(screen.getByRole('button',{name:'Filters en sorteren'}));
   fireEvent.change(screen.getByLabelText('Commerciële werkbak'),{target:{value:'history'}});
   fireEvent.change(screen.getByLabelText('Weergave'),{target:{value:'list'}});
   expect(screen.queryByText('Object C archief')).not.toBeInTheDocument();
   fireEvent.click(screen.getByRole('button',{name:'Toepassen'}));
   expect(screen.getByText('Object C archief')).toBeInTheDocument();
   expect(screen.getByRole('region',{name:'V2-objectpipeline'})).toHaveAttribute('data-pipeline-list','true');
   expect(f.setStage).not.toHaveBeenCalled();
 });
});

describe('Read-only financial controls',()=>{
 it('renders known totals without mathematical prefixes and distinguishes unknown from known zero',()=>{
   expect(formatPipelineAmount(7269000,3,true,12)).toMatch(/€\s*7\.269\.000/);
   expect(formatPipelineAmount(7269000,3,true,12)).not.toContain('≥');
   expect(formatPipelineAmount(0,2,true,2)).toBe('—');
   expect(formatPipelineAmount(0,0,false,0)).toBe('—');
   expect(formatPipelineAmount(0,0,true,0)).toMatch(/€\s*0/);
   expect(formatPipelineAmount(0,1,true,2)).toMatch(/€\s*0/);
 });

 it('shows compact amounts by object and approved weighting',()=>{
   render(<MemoryRouter><PipelineV2Preview kind="object"/></MemoryRouter>);
   expect(screen.getByLabelText('Financiële pipelineprognose')).toHaveTextContent('Potentiële courtage');
   expect(within(screen.getByRole('region',{name:'4. Indicatie & bezichtiging'})).getByLabelText('Financiën fase')).toHaveTextContent('30%');
   expect(screen.queryByText(/Bekend minimum/)).not.toBeInTheDocument();
   expect(screen.queryByText(/Actieve selectie · courtage/)).not.toBeInTheDocument();
   fireEvent.click(screen.getByRole('button',{name:'Toelichting financiële prognose'}));
   expect(screen.getByText(/De bedragen gelden voor de actieve selectie/)).toBeInTheDocument();
   fireEvent.click(screen.getByRole('button',{name:'Toelichting financiële prognose'}));
   fireEvent.click(screen.getByRole('button',{name:'Pipelineweging'}));
   expect(screen.getByLabelText('8. Notarieel traject percentage')).toHaveValue(95);
 });
 it('does not expose a phase writer when review flag is off',()=>{
   f.write=false;
   render(<MemoryRouter><PipelineV2Preview kind="object"/></MemoryRouter>);
   expect(screen.queryByLabelText('Fase wijzigen · Object A')).not.toBeInTheDocument();
   expect(screen.getByText('Object A').closest('article')).toHaveAttribute('draggable','false');
   expect(f.transition).not.toHaveBeenCalled();
 });
});

describe('Grouped board drag confirmation (isolated writer mock)',()=>{
 it('drag opens exact milestone choices and sends no mutation before confirmation',async()=>{
  f.write=true;f.transition.mockResolvedValue({revision:2});
  const {container}=render(<MemoryRouter><PipelineV2Preview kind="object"/></MemoryRouter>);
  const card=screen.getByText('Object A').closest('article')!;
  const target=container.querySelector('[data-pipeline-stage="intake"]')!;
  const values=new Map<string,string>();const transfer={setData:(k:string,v:string)=>values.set(k,v),getData:(k:string)=>values.get(k)??'',effectAllowed:'none',dropEffect:'none'};
  expect(card).toHaveAttribute('draggable','true');
  fireEvent.dragStart(card,{dataTransfer:transfer});
  expect(transfer.getData('text/plain')).toBe('a');
  fireEvent.dragOver(target,{dataTransfer:transfer});fireEvent.drop(target,{dataTransfer:transfer});
  expect(screen.getByRole('dialog')).toBeInTheDocument();expect(f.transition).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Reden fasewijziging'),{target:{value:'Opnieuw beoordelen'}});
  fireEvent.click(screen.getByRole('button',{name:'Bevestig fase'}));
  await waitFor(()=>expect(f.transition).toHaveBeenCalledWith(expect.objectContaining({kind:'object',objectId:'a',entityId:'a',revision:1,target:'lead',reason:'Opnieuw beoordelen'})));
  expect(f.transition).toHaveBeenCalledOnce();expect(f.setStage).not.toHaveBeenCalled();
 });
 it('offers the same confirmation through a touch-friendly phase selector, with cancellation leaving the object untouched',()=>{
  f.write=true;
  render(<MemoryRouter><PipelineV2Preview kind="object"/></MemoryRouter>);
  fireEvent.change(screen.getByLabelText('Fase wijzigen · Object A'),{target:{value:'intake'}});
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(f.transition).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Annuleren',exact:true}));
  expect(f.transition).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
 });
 it('never sends a generic move into the transaction lane',()=>{
  f.write=true;
  const {container}=render(<MemoryRouter><PipelineV2Preview kind="object"/></MemoryRouter>);
  const card=screen.getByText('Object A').closest('article')!;
  const target=container.querySelector('[data-pipeline-stage="notary"]')!;
  const transfer={setData:vi.fn(),getData:()=> 'a',effectAllowed:'none',dropEffect:'none'};
  fireEvent.dragStart(card,{dataTransfer:transfer});fireEvent.drop(target,{dataTransfer:transfer});
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();expect(f.transition).not.toHaveBeenCalled();
 });
});
