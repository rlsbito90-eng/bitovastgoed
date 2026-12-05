import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import '../src/index.css';
import BezichtigingPlanning from '@/components/bezichtigingen/BezichtigingPlanning';
import BezichtigingenOverzicht from '@/components/bezichtigingen/BezichtigingenOverzicht';
import BezichtigingRondgang from '@/components/bezichtigingen/BezichtigingRondgang';
import type {Bezoek,KandidaatOptie,PlanInput} from '@/lib/bezichtigingen/planning';
import type {BezoekWijziging} from '@/lib/bezichtigingen/rondgang';
const k:KandidaatOptie={id:'fixture-k',objectId:'fixture-o',relatieId:'fixture-r',objectNaam:'Fictief transformatieobject',relatieNaam:'Fictieve koper',fase:'interesse_ontvangen',feeAkkoord:false,vraagprijs:485000};
const clock='2026-12-05T08:00:00Z';
function App(){
 const [rows,setRows]=useState<Bezoek[]>([]);
 const [open,setOpen]=useState<string|null>(null);
 const [tasks,setTasks]=useState(0);
 const [contacts,setContacts]=useState(0);
 const selected=rows.find(v=>v.id===open);
 async function plan(input:PlanInput){
  const v:Bezoek={...input,status:'gepland',checklist_antwoorden:{},observaties:null,interesse:'onbekend',prijsverwachting_eur:null,bezwaren:null,aankoopvoorwaarden:null,vervolgactie:null,vervolgdatum:null,contactmoment_id:null,revisie:0,updated_at:clock};
  setRows(old=>[...old,v]);
 }
 async function save(id:string,revision:number,payload:BezoekWijziging){
  const current=rows.find(v=>v.id===id);
  if(!current||current.revisie!==revision||!['gepland','in_uitvoering'].includes(current.status))throw Error('Fictieve revisie gewijzigd.');
  const completed=payload.status==='afgerond';
  const next:Bezoek={...current,...payload,revisie:revision+1,contactmoment_id:completed?'fixture-contact-'+id:null,afgerond_op:completed?clock:null};
  setRows(old=>old.map(v=>v.id===id?next:v));
  if(completed){setContacts(n=>n+1);if(payload.vervolgdatum)setTasks(n=>n+1);}
  return next;
 }
 return <main className="mx-auto max-w-3xl p-3 space-y-4">
  <h1 className="text-xl font-semibold">Bezichtigingen — fictieve acceptatie</h1>
  <p className="text-sm">Geen productiegegevens. Opslag uitsluitend in browsergeheugen.</p>
  <p data-testid="fixture-counters">Gesimuleerde contactmomenten: {contacts} · taken: {tasks}</p>
  {selected?<BezichtigingRondgang key={selected.id} bezoek={selected} kandidaat={k} relaties={[]} contactpersonen={[]} onClose={()=>setOpen(null)} onSave={save}/>:
  <><BezichtigingPlanning kandidaten={[k]} initialKandidaatId={k.id} onPlan={plan}/><BezichtigingenOverzicht bezoeken={rows} kandidaten={[k]} nu={clock} onOpen={setOpen} onHerplan={async(id,tijd,revisie)=>{const v=rows.find(x=>x.id===id);if(!v||v.revisie!==revisie)throw Error('Revisie gewijzigd');setRows(old=>old.map(x=>x.id===id?{...x,gepland_op:tijd,revisie:revisie+1}:x));}}/></>}
 </main>;
}
createRoot(document.getElementById('root')!).render(<MemoryRouter><App/></MemoryRouter>);
