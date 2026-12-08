import {afterEach,describe,it,expect,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import BezichtigingPlanning from '@/components/bezichtigingen/BezichtigingPlanning';
import BezichtigingRondgang from '@/components/bezichtigingen/BezichtigingRondgang';
import type {Bezoek,KandidaatOptie} from '@/lib/bezichtigingen/planning';
import type {BezoekWijziging} from '@/lib/bezichtigingen/rondgang';
// No authentication, Supabase or Storage network calls: the actual UI components
// are exercised with mocked persistence and separately tested SQL policies.
vi.mock('@/components/bezichtigingen/BezichtigingAanwezigen',()=>({default:()=>null}));
vi.mock('@/components/bezichtigingen/BezichtigingBijlagen',()=>({default:()=>null}));
afterEach(()=>cleanup());
const kandidaat:KandidaatOptie={id:'k',objectId:'o',relatieId:'r',objectNaam:'Fictief object',relatieNaam:'Fictieve koper',fase:'interesse_ontvangen',feeAkkoord:false,vraagprijs:485000};
const bezoek:Bezoek={id:'v',object_pipeline_id:'k',gepland_op:'2026-12-05T09:00:00Z',status:'gepland',vastgoedtype:'transformatie',doel:null,checklist_snapshot:[{key:'doel',label:'Aankoopdoel'}],checklist_antwoorden:{},observaties:null,interesse:'onbekend',prijsverwachting_eur:null,bezwaren:null,aankoopvoorwaarden:null,contactmoment_id:null,vervolgactie:null,vervolgdatum:null,revisie:0,updated_at:'2026-12-01T10:00:00Z'};
function rondgang(v=bezoek,onSave=vi.fn(async(_id:string,_rev:number,payload:BezoekWijziging):Promise<Bezoek>=>({...v,...payload,revisie:v.revisie+1}))){
 render(<MemoryRouter><BezichtigingRondgang bezoek={v} kandidaat={kandidaat} relaties={[]} contactpersonen={[]} onSave={onSave} onClose={()=>{}}/></MemoryRouter>);
 return onSave;
}
describe('Bezichtigingen V1 UI acceptatie (synthetisch)',()=>{
 it('plant een transformatie met vooraf geselecteerde kandidaat en Nederlandse tijd',async()=>{
  const plan=vi.fn(async(_input:import('@/lib/bezichtigingen/planning').PlanInput)=>{});
  render(<BezichtigingPlanning kandidaten={[kandidaat]} initialKandidaatId="k" onPlan={plan}/>);
  fireEvent.change(screen.getByLabelText('Datum en tijd (Nederland)'),{target:{value:'2026-12-05T10:00'}});
  fireEvent.change(screen.getByLabelText('Vastgoedtype'),{target:{value:'transformatie'}});
  fireEvent.click(screen.getByRole('button',{name:'Bezichtiging plannen'}));
  await waitFor(()=>expect(plan).toHaveBeenCalledTimes(1));
  expect(plan.mock.calls[0][0]).toMatchObject({object_pipeline_id:'k',gepland_op:'2026-12-05T09:00:00.000Z',vastgoedtype:'transformatie'});
  await screen.findByText('Bezichtiging gepland.');
 });
 it('rondt direct af zonder verplichte checklist, taak of prijs',async()=>{
  const save=rondgang();
  fireEvent.click(screen.getByRole('button',{name:'Bezichtiging afronden'}));
  await screen.findByText('Bezichtiging afgerond.');
  expect(save).toHaveBeenCalledWith('v',0,expect.objectContaining({status:'afgerond',vervolgactie:null,prijsverwachting_eur:null,checklist_antwoorden:{}}));
  expect(screen.queryByRole('button',{name:'Bezichtiging afronden'})).not.toBeInTheDocument();
 });
 it('blokkeert een halve vervolgafspraak en bewaart daarna de expliciete vervolgactie',async()=>{
  const save=rondgang();
  fireEvent.change(screen.getByLabelText('Afgesproken vervolg'),{target:{value:'Koopvoorstel opvragen'}});
  fireEvent.click(screen.getByRole('button',{name:'Bezichtiging afronden'}));
  await screen.findByRole('alert');
  expect(save).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Uiterlijk op'),{target:{value:'2026-12-09'}});
  fireEvent.click(screen.getByRole('button',{name:'Bezichtiging afronden'}));
  await screen.findByText('Bezichtiging afgerond.');
  expect(save).toHaveBeenCalledWith('v',0,expect.objectContaining({vervolgactie:'Koopvoorstel opvragen',vervolgdatum:'2026-12-09'}));
 });
});
