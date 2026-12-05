import { useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { checklistVoor, TYPES, type VastgoedType } from '@/lib/bezichtigingen/model';
import { maakPlanning, TYPE_LABELS, type KandidaatOptie, type PlanInput } from '@/lib/bezichtigingen/planning';

type Props={kandidaten:KandidaatOptie[]; initialKandidaatId?:string; onPlan:(input:PlanInput)=>Promise<void>};
const inputClass='w-full rounded-md border border-input bg-background p-2 text-sm';
/** No production route until the new database contract is validated. */
export default function BezichtigingPlanning({kandidaten,initialKandidaatId,onPlan}:Props){
  const [zoek,setZoek]=useState('');
  const [id,setId]=useState(initialKandidaatId??'');
  const [tijd,setTijd]=useState('');
  const [type,setType]=useState<VastgoedType|''>('');
  const [doel,setDoel]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [melding,setMelding]=useState('');
  const pending=useRef(false);
  const requestId=useRef<string|null>(null);
  const actief=kandidaten.filter(k=>!['afgevallen','afgerond'].includes(k.fase));
  const kandidaat=actief.find(k=>k.id===id);
  const zichtbaar=actief.filter(k=>k.id===id||`${k.objectNaam} ${k.relatieNaam}`.toLowerCase().includes(zoek.toLowerCase()));
  const geldigType=type!=='' && TYPES.includes(type as VastgoedType);
  async function submit(e:FormEvent){
    e.preventDefault();
    if(pending.current)return;
    setError('');setMelding('');
    if(!kandidaat||!geldigType){setError('Selecteer een actieve kandidaat en vastgoedtype.');return;}
    pending.current=true;setBusy(true);
    try{
      requestId.current??=crypto.randomUUID();
      await onPlan(maakPlanning(requestId.current,kandidaat,type as VastgoedType,tijd,doel));
      requestId.current=null;setTijd('');setDoel('');setMelding('Bezichtiging gepland.');
    }catch(err){setError(err instanceof Error?err.message:'Plannen mislukt. Probeer opnieuw.');}
    finally{pending.current=false;setBusy(false);}
  }
  return <form className="section-card space-y-4 p-4 sm:p-6" onSubmit={submit}>
    <h2 className="section-title">Bezichtiging plannen</h2>
    <fieldset disabled={busy} className="space-y-3">
      <label className="block space-y-1 text-sm">Zoek object of kandidaat
        <input className={inputClass} value={zoek} onChange={e=>setZoek(e.target.value)}/>
      </label>
      <label className="block space-y-1 text-sm">Object en kandidaat
        <select required className={inputClass} value={id} onChange={e=>setId(e.target.value)}>
          <option value="">Selecteer bestaande kandidaat</option>
          {zichtbaar.map(k=><option key={k.id} value={k.id}>{k.objectNaam} · {k.relatieNaam}</option>)}
        </select>
      </label>
      {kandidaat&&<div className="rounded-md border p-3 text-sm space-y-1">
        <p className="font-medium">{kandidaat.objectNaam}</p>
        <p>{kandidaat.relatieNaam}</p>
        {kandidaat.vraagprijs!=null&&<p>Vraagprijs: {new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR',maximumFractionDigits:0}).format(kandidaat.vraagprijs)}</p>}
        <p>Fee: {kandidaat.feeAkkoord?'Akkoord volgens pipeline':'Niet als akkoord geregistreerd'}</p>
      </div>}
      <label className="block space-y-1 text-sm">Datum en tijd (Nederland)
        <input required type="datetime-local" className={inputClass} value={tijd} onChange={e=>setTijd(e.target.value)}/>
      </label>
      <label className="block space-y-1 text-sm">Vastgoedtype
        <select required className={inputClass} value={type} onChange={e=>setType(e.target.value as VastgoedType|'')}>
          <option value="">Selecteer type</option>
          {TYPES.map(t=><option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
        </select>
      </label>
      <label className="block space-y-1 text-sm">Doel van de bezichtiging (optioneel)
        <textarea className={inputClass} rows={2} value={doel} onChange={e=>setDoel(e.target.value)}/>
      </label>
      {geldigType&&<details className="rounded-md border p-3">
        <summary className="text-sm font-medium cursor-pointer">Voorbereiding · {checklistVoor(type as VastgoedType).length} aandachtspunten</summary>
        <ul className="list-disc pl-5 text-sm mt-2 space-y-1">{checklistVoor(type as VastgoedType).map(x=><li key={x.key}>{x.label}</li>)}</ul>
      </details>}
      <Button type="submit" className="w-full sm:w-auto" disabled={!kandidaat||!tijd||!geldigType||busy}>{busy?'Opslaan…':'Bezichtiging plannen'}</Button>
    </fieldset>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    {melding&&<p role="status" className="text-sm">{melding}</p>}
  </form>;
}
