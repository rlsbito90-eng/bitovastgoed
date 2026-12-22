import { cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import ObjectPipelineKanban from './ObjectPipelineKanban';
import KandidatenKanban from './KandidatenKanban';
import PipelinePage from '@/pages/PipelinePage';
const fixture=vi.hoisted(()=>({
 user:'test-0', mobile:false, data:{
  objecten:[
   {id:'a',titel:'Alpha Amsterdam',plaats:'Amsterdam',status:'beschikbaar',pipelineStageId:'lead',datumToegevoegd:'2026-10-10',vraagprijs:200,commercielePrioriteit:'hoog'},
   {id:'b',titel:'Beta Tilburg',plaats:'Tilburg',status:'onder_optie',pipelineStageId:'lead',datumToegevoegd:'2026-12-10',vraagprijs:300,commercielePrioriteit:'laag'},
   {id:'c',titel:'Archief',plaats:'Tilburg',status:'verkocht',isArchived:true,pipelineStageId:'lead',datumToegevoegd:'2026-09-10'},
   {id:'d',titel:'Delta',plaats:'Zwolle',status:'beschikbaar',datumToegevoegd:'2026-12-01'}
  ],
  pipelineKandidaten:[
   {id:'k1',objectId:'a',relatieId:'r1',pipelineFase:'match_gevonden',interesseNiveau:'warm',createdAt:'2026-10-10',commercielePrioriteit:'hoog'},
   {id:'k2',objectId:'b',relatieId:'r2',pipelineFase:'match_gevonden',interesseNiveau:'warm',createdAt:'2026-12-10',volgendeActie:'bellen',volgendeActieDatum:'2026-12-22'}
  ],
  contactpersonen:[],
  stages:[{id:'lead',name:'Lead',color:'#8397a8'},{id:'closing',name:'Closing'}],
  relations:[{id:'r1',bedrijfsnaam:'Relatie A'},{id:'r2',bedrijfsnaam:'Relatie B'}],
 },
 setStage:vi.fn(),updateCandidate:vi.fn()
}));
vi.mock('@/hooks/useBiedingen',()=>({useBiedingen:()=>({items:[],loading:false,error:null,refresh:vi.fn()})}));
vi.mock('@/hooks/usePipelineFeeReporting',()=>({usePipelineFeeReporting:()=>({rows:[{objectId:'a',feeSource:'object',pipelineFee:22,objectForecastFeeReference:22}],loading:false,error:null})}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:fixture.user}})}));
vi.mock('@/hooks/use-mobile',()=>({useIsMobile:()=>fixture.mobile}));
vi.mock('@/hooks/usePropertyTaxonomie',()=>({usePropertyTaxonomie:()=>({propertyTypes:[],dealTypes:[]})}));
vi.mock('@/hooks/useDataStore',()=>({useDataStore:()=>({
 ...fixture.data,
 pipelineStages:fixture.data.stages.map(x=>({...x,slug:x.id,isWon:false,isLost:false})),loading:false,aiAttentionSourceReady:true,
 getDefaultObjectPipeline:()=>({id:'pipeline'}),
 getStagesVoorPipeline:()=>fixture.data.stages,
 getObjectById:(id:string)=>fixture.data.objecten.find(o=>o.id===id),
 getRelatieById:(id:string)=>fixture.data.relations.find(r=>r.id===id),
 setObjectPipelineStage:fixture.setStage,updatePipelineKandidaat:fixture.updateCandidate,
})}));
vi.mock('@/lib/relatieNaam',()=>({getRelatieDropdownLabel:(r:{bedrijfsnaam:string})=>r.bedrijfsnaam}));
vi.mock('@/components/pipeline/PipelineKandidaatDialog',()=>({default:()=>null}));
vi.mock('@/components/forms/AanbiedingsReactieDialog',()=>({default:()=>null}));
let sequence=0;
beforeEach(()=>{fixture.user='test-'+(++sequence);fixture.mobile=false;fixture.setStage.mockClear();fixture.updateCandidate.mockClear();});
afterEach(cleanup);
const open=()=>fireEvent.click(screen.getByRole('button',{name:'Filters en sorteren'}));
const apply=()=>fireEvent.click(screen.getByRole('button',{name:'Toepassen'}));
describe('Compact pipeline actual boards',()=>{
 it('starts with all active objects, respects status filter, preserves view on return and never writes pipeline stages on presentation changes',()=>{
  const first=render(<MemoryRouter><ObjectPipelineKanban/></MemoryRouter>);
  expect(screen.getByText('3 actieve objecten')).toBeInTheDocument();
  expect(screen.queryByText('Archief')).not.toBeInTheDocument();
  expect(screen.getByText('Alpha Amsterdam')).toBeInTheDocument();
  expect(screen.queryByLabelText('Objectstatus')).not.toBeInTheDocument();
  open();
  fireEvent.change(screen.getByLabelText('Objectstatus'),{target:{value:'onder_optie'}});
  expect(screen.getByText('Alpha Amsterdam')).toBeInTheDocument();
  apply();
  expect(screen.queryByText('Alpha Amsterdam')).not.toBeInTheDocument();
  expect(screen.getByText('Beta Tilburg')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Lijstweergave'}));
  first.unmount();
  render(<MemoryRouter><ObjectPipelineKanban/></MemoryRouter>);
  expect(screen.getByRole('button',{name:'Lijstweergave'})).toHaveAttribute('aria-pressed','true');
  expect(screen.getByRole('button',{name:'Verwijder filter Objectstatus: Onder optie'})).toBeInTheDocument();
  expect(fixture.setStage).not.toHaveBeenCalled();
 });
 it('sorts real object cards within their stage and optionally hides empty stages',()=>{
  const {container}=render(<MemoryRouter><ObjectPipelineKanban/></MemoryRouter>);
  open();
  fireEvent.change(screen.getByLabelText('Sorteren binnen fase'),{target:{value:'newest'}});
  fireEvent.change(screen.getByLabelText('Lege fasen'),{target:{value:'hide'}});
  apply();
  const lead=container.querySelector('[data-pipeline-stage="lead"]')!;
  expect(within(lead as HTMLElement).getAllByRole('button')[0]).toHaveTextContent('Beta Tilburg');
  expect(container.querySelector('[data-pipeline-stage="closing"]')).toBeNull();
  expect(container.querySelector('[data-pipeline-stage="unassigned"]')).not.toBeNull();
 });
 it('retains the independent candidate controls and filters by selected relation',()=>{
  render(<MemoryRouter><KandidatenKanban/></MemoryRouter>);
  expect(screen.getByText('2 kandidaten')).toBeInTheDocument();
  expect(screen.getByText('Relatie A')).toBeInTheDocument();
  open();
  fireEvent.change(screen.getByLabelText('Relatie'),{target:{value:'r2'}});
  apply();
  expect(screen.queryByText('Relatie A')).not.toBeInTheDocument();
  expect(screen.getByRole('link',{name:'Relatie B'})).toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Verwijder filter Relatie: Relatie B'})).toBeInTheDocument();
  expect(screen.getByText('1 van 2 kandidaten')).toBeInTheDocument();
  expect(fixture.updateCandidate).not.toHaveBeenCalled();
 });
});


describe('Phone classic board filters',()=>{
 it.each([['object',ObjectPipelineKanban,'Objectpipeline scrollgebied'],['candidate',KandidatenKanban,'Kandidatenpipeline scrollgebied']] as const)('keeps %s view switching in the sheet, without a separate toolbar',(_kind,Board,label)=>{
  fixture.mobile=true;
  render(<MemoryRouter><Board/></MemoryRouter>);
  expect(screen.queryByLabelText('Ga naar fase')).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Lijstweergave'})).not.toBeInTheDocument();
  open();
  fireEvent.change(screen.getByLabelText('Weergave'),{target:{value:'list'}});
  apply();
  expect(screen.getByRole('region',{name:label})).toHaveAttribute('data-pipeline-list','true');
  fireEvent.click(screen.getByRole('button',{name:/Verwijder filter Weergave/}));
  expect(screen.getByRole('region',{name:label})).not.toHaveAttribute('data-pipeline-list');
  expect(fixture.setStage).not.toHaveBeenCalled();expect(fixture.updateCandidate).not.toHaveBeenCalled();
 });
});

describe('Pipeline scroll layout',()=>{
 it('exposes the actual scroll viewport immediately, preserves it across list / kanban and scopes controls to the active tab',()=>{
  const {container}=render(<MemoryRouter initialEntries={['/pipeline?v2=0']}><PipelinePage/></MemoryRouter>);
  const objectBoard=screen.getByRole('region',{name:'Objectpipeline scrollgebied'});
  expect(objectBoard).toHaveAttribute('data-crm-scroll','object-kanban');
  expect(objectBoard).toHaveAttribute('tabindex','0');
  const controls=container.querySelector('[data-pipeline-toolbar]');
  expect(controls).toContainElement(screen.getByRole('textbox',{name:'Zoek object…'}));
  expect(controls).toContainElement(screen.getByRole('button',{name:'Kanbanweergave'}));
  fireEvent.click(screen.getByRole('button',{name:'Lijstweergave'}));
  expect(screen.getByRole('region',{name:'Objectpipeline scrollgebied'})).toHaveAttribute('data-pipeline-list','true');
  fireEvent.click(screen.getByRole('button',{name:'Kanbanweergave'}));
  expect(screen.getByRole('region',{name:'Objectpipeline scrollgebied'})).not.toHaveAttribute('data-pipeline-list');
  fireEvent.mouseDown(screen.getByRole('tab',{name:/Kandidaten/}),{button:0,ctrlKey:false});
  expect(screen.getByRole('region',{name:'Kandidatenpipeline scrollgebied'})).toHaveAttribute('data-crm-scroll','candidate-kanban');
  expect(screen.queryByRole('region',{name:'Objectpipeline scrollgebied'})).not.toBeInTheDocument();
  expect(fixture.setStage).not.toHaveBeenCalled();
  expect(fixture.updateCandidate).not.toHaveBeenCalled();
 });
});

describe('Default grouped overview and temporary edit mode',()=>{
 it('opens the eight-stage overview by default and switches to the editable board without writing',()=>{
 const {container}=render(<MemoryRouter initialEntries={['/pipeline']}><PipelinePage/></MemoryRouter>);
 expect(screen.getByRole('region',{name:'V2-objectpipeline'})).toBeInTheDocument();
 expect(container.querySelectorAll('[data-pipeline-stage]')).toHaveLength(8);
 fireEvent.click(screen.getByRole('button',{name:'Technisch traject'}));
 expect(screen.getByRole('region',{name:'Objectpipeline scrollgebied'})).toBeInTheDocument();
 fireEvent.mouseDown(screen.getByRole('tab',{name:/Kandidaten/}),{button:0,ctrlKey:false});
 expect(screen.getByRole('region',{name:'Kandidatenpipeline scrollgebied'})).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Terug naar overzicht'}));
 expect(screen.getByRole('region',{name:'V2-kandidatenpipeline'})).toBeInTheDocument();
 expect(fixture.setStage).not.toHaveBeenCalled();expect(fixture.updateCandidate).not.toHaveBeenCalled();
 });
});

function dragData(){
 const values=new Map<string,string>();
 return {setData:(k:string,v:string)=>values.set(k,v),getData:(k:string)=>values.get(k)??'',effectAllowed:'none',dropEffect:'none'};
}
describe('Legacy editing board transfer and per-card fee',()=>{
 it('renders the same verified fee; an internal drag sends the exact object stage to the existing action once',async()=>{
  const {container}=render(<MemoryRouter><ObjectPipelineKanban/></MemoryRouter>);
  const card=screen.getByText('Alpha Amsterdam').closest('[draggable]')!;
  expect(within(card as HTMLElement).getByLabelText('Potentiële courtage object')).toHaveTextContent(/€\s*22/);
  const target=container.querySelector('[data-pipeline-stage="closing"]')!;
  const transfer=dragData();
  fireEvent.dragStart(card,{dataTransfer:transfer});
  expect(transfer.getData('text/plain')).toBe('a');
  fireEvent.dragOver(target,{dataTransfer:transfer});fireEvent.drop(target,{dataTransfer:transfer});
  await waitFor(()=>expect(fixture.setStage).toHaveBeenCalledWith('a','closing',{manual:true}));
  expect(fixture.setStage).toHaveBeenCalledOnce();
 });
 it('ignores a mismatched payload, and supports a candidate drag using the existing action',async()=>{
  const {container}=render(<MemoryRouter><KandidatenKanban/></MemoryRouter>);
  const card=screen.getByRole('link',{name:'Relatie A'}).closest('[draggable=true]')!;
  const target=container.querySelector('[data-pipeline-stage="teaser_verstuurd"]')!;
  const transfer=dragData();fireEvent.dragStart(card,{dataTransfer:transfer});
  const external=dragData();external.setData('text/plain','wrong');
  fireEvent.drop(target,{dataTransfer:external});expect(fixture.updateCandidate).not.toHaveBeenCalled();
  fireEvent.dragOver(target,{dataTransfer:transfer});fireEvent.drop(target,{dataTransfer:transfer});
  await waitFor(()=>expect(fixture.updateCandidate).toHaveBeenCalledWith('k1',{pipelineFase:'teaser_verstuurd'}));
  expect(fixture.updateCandidate).toHaveBeenCalledOnce();
 });
});
