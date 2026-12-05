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
const demoKandidaten:KandidaatOptie[]=[k,{...k,id:'fixture-k2',objectId:'fixture-o2',relatieId:'fixture-r2',objectNaam:'Fictieve bedrijfsruimte',relatieNaam:'Voorbeeldbelegger B',vraagprijs:695000},{...k,id:'fixture-k3',objectId:'fixture-o3',relatieId:'fixture-r3',objectNaam:'Fictieve ontwikkellocatie',relatieNaam:'Voorbeeldontwikkelaar C',vraagprijs:1250000}];
const sampleRows:Bezoek[]=[
 ['sample-1',k.id,'2026-12-07T09:00:00Z','gepland'],['sample-2','fixture-k2','2026-12-07T13:30:00Z','gepland'],['sample-3','fixture-k3','2026-12-09T10:00:00Z','gepland'],['sample-4','fixture-k2','2026-12-04T10:00:00Z','gepland'],['sample-5',k.id,'2026-12-03T09:00:00Z','afgerond']
].map(([id,object_pipeline_id,gepland_op,status])=>({id,object_pipeline_id,gepland_op,status:status as Bezoek['status'],vastgoedtype:'transformatie',doel:'Haalbaarheid en aankoopvoorwaarden bespreken',checklist_snapshot:[{key:'doel',label:'Aankoopdoel'},{key:'voorwaarden',label:'Aankoopvoorwaarden'}],checklist_antwoorden:status==='afgerond'?{doel:'besproken'}:{},observaties:status==='afgerond'?'Kandidaat wil de technische en planologische haalbaarheid nader onderzoeken.':null,interesse:status==='afgerond'?'serieus':'onbekend',prijsverwachting_eur:null,bezwaren:null,aankoopvoorwaarden:null,vervolgactie:status==='afgerond'?'Koopvoorstel opvragen':null,vervolgdatum:status==='afgerond'?'2026-12-09':null,contactmoment_id:status==='afgerond'?'sample-contact':null,revisie:0,updated_at:clock}));
function App(){
 const [planningOpen,setPlanningOpen]=useState(false);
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
 return <main className="mx-auto max-w-5xl min-w-0 p-4 sm:p-6 space-y-5">
  <header className="flex flex-wrap gap-4 items-center justify-between border-b pb-5"><div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Commerciële opvolging</p><h1 className="text-2xl font-semibold">Bezichtigingen — fictieve acceptatie</h1></div>{!selected&&<button className="min-h-11 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-medium" aria-expanded={planningOpen} onClick={()=>setPlanningOpen(v=>!v)}>{planningOpen?"Planning sluiten":"Nieuwe bezichtiging"}</button>}</header>
  <p className="text-sm">Geen productiegegevens. Opslag uitsluitend in browsergeheugen.</p>
  {!selected&&<button className="rounded-lg border bg-card px-3 py-2 text-sm" disabled={rows.some(v=>v.id.startsWith("sample-"))} onClick={()=>setRows(old=>[...old,...sampleRows])}>Voorbeeldafspraken laden</button>}
  <p data-testid="fixture-counters">Gesimuleerde contactmomenten: {contacts} · taken: {tasks}</p>
  {selected?<BezichtigingRondgang key={selected.id} bezoek={selected} kandidaat={demoKandidaten.find(c=>c.id===selected.object_pipeline_id)} relaties={[]} contactpersonen={[]} onClose={()=>setOpen(null)} onSave={save}/>:
  <>{planningOpen&&<BezichtigingPlanning kandidaten={demoKandidaten} initialKandidaatId={k.id} onPlan={plan}/>}<BezichtigingenOverzicht bezoeken={rows} kandidaten={demoKandidaten} nu={clock} onOpen={setOpen} onHerplan={async(id,tijd,revisie)=>{const v=rows.find(x=>x.id===id);if(!v||v.revisie!==revisie)throw Error('Revisie gewijzigd');setRows(old=>old.map(x=>x.id===id?{...x,gepland_op:tijd,revisie:revisie+1}:x));}}/></>}
 </main>;
}
createRoot(document.getElementById('root')!).render(<MemoryRouter><App/></MemoryRouter>);
