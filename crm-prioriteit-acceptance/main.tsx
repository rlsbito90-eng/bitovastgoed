import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {FixtureStore,useDataStore} from './store';
import CommercielePrioriteitSelect from '@/components/CommercielePrioriteitSelect';
import ContactpersonenPanel from '@/components/relatie/ContactpersonenPanel';
import HandelsnamenPanel from '@/components/relatie/HandelsnamenPanel';
import PersoonsregisterDialog from '@/components/relatie/PersoonsregisterDialog';
import type {CommercielePrioriteit} from '@/lib/commercielePrioriteit';
import '@/index.css';
function App(){
 const s=useDataStore();
 const [object,setObject]=useState<CommercielePrioriteit>('normaal');
 const [kandidaat,setKandidaat]=useState<CommercielePrioriteit|null>(null);
 const [open,setOpen]=useState(false);
 const [bedrijf,setBedrijf]=useState('a');
 const relatie=s.getRelatieById(bedrijf)!;
 return <main className="mx-auto max-w-3xl p-4 space-y-6 min-w-0">
 <h1 className="text-xl font-semibold">CRM acceptatie — fictieve gegevens</h1>
 <section aria-label="Prioriteiten" className="space-y-2"><CommercielePrioriteitSelect label="Objectprioriteit" waarde={object} onSave={async v=>setObject(v)}/>
 <CommercielePrioriteitSelect volgtObject label="Kandidaatprioriteit" waarde={kandidaat} objectPrioriteit={object} onSave={async v=>setKandidaat(v)}/></section>
 <section aria-label="Onderneming" className="space-y-3">
 <label>Onderneming <select aria-label="Onderneming" value={bedrijf} onChange={e=>setBedrijf(e.target.value)}><option value="a">Voorbeeld Belegging BV</option><option value="b">Voorbeeld Ontwikkeling BV</option></select></label>
 <ContactpersonenPanel key={bedrijf} relatieId={bedrijf}/>
 <HandelsnamenPanel key={'namen'+bedrijf} relatie={relatie} onSave={p=>s.updateRelatie(bedrijf,p)}/>
 </section>
 <button type="button" onClick={()=>setOpen(true)}>Personenregister openen</button>
 {open&&<PersoonsregisterDialog open onOpenChange={setOpen}/>}
 </main>;
}
createRoot(document.getElementById('root')!).render(<MemoryRouter><FixtureStore><App/></FixtureStore></MemoryRouter>);
