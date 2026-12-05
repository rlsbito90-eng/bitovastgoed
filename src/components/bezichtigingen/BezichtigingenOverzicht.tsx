import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { filterBezoeken,STATUS_LABELS,toonBezoektijd,amsterdamInvoer,amsterdamNaarIso,type Bezoek,type BezoekFilter,type KandidaatOptie } from '@/lib/bezichtigingen/planning';
const filters:{key:BezoekFilter;label:string}[]=[{key:'aankomend',label:'Aankomend'},{key:'aandacht',label:'Aandacht nodig'},{key:'historie',label:'Historie'},{key:'alles',label:'Alles'}];
type Props={bezoeken:Bezoek[];kandidaten:KandidaatOptie[];onHerplan:(id:string,tijd:string,revisie:number)=>Promise<void>;onOpen:(id:string)=>void;nu?:string};
export default function BezichtigingenOverzicht({bezoeken,kandidaten,onHerplan,onOpen,nu=new Date().toISOString()}:Props){
 const [filter,setFilter]=useState<BezoekFilter>('aankomend');
 const [zoek,setZoek]=useState('');
 const [bewerken,setBewerken]=useState<Bezoek|null>(null);
 const [tijd,setTijd]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const lookup=new Map(kandidaten.map(k=>[k.id,k]));
 const rows=filterBezoeken(bezoeken,filter,nu).filter(v=>{
   const k=lookup.get(v.object_pipeline_id);
   return (k?k.objectNaam+' '+k.relatieNaam:'Kandidaat niet beschikbaar').toLowerCase().includes(zoek.toLowerCase());
 });
 async function opslaan(){
   if(!bewerken||busy)return;
   setBusy(true);setError('');
   try{await onHerplan(bewerken.id,amsterdamNaarIso(tijd),bewerken.revisie);setBewerken(null);}
   catch(e){setError(e instanceof Error?e.message:'Herplannen mislukt.');}
   finally{setBusy(false);}
 }
 return <section className="section-card space-y-4 p-4 sm:p-6">
   <h2 className="section-title">Bezichtigingen</h2>
   <div className="flex flex-wrap gap-2" aria-label="Filter bezichtigingen">
   {filters.map(f=><Button key={f.key} variant={filter===f.key?'default':'outline'} size="sm" onClick={()=>setFilter(f.key)} aria-pressed={filter===f.key}>{f.label} ({filterBezoeken(bezoeken,f.key,nu).length})</Button>)}
   </div>
   <label className="block text-sm">Zoek in bezichtigingen<input className="w-full rounded-md border bg-background p-2" value={zoek} onChange={e=>setZoek(e.target.value)}/></label>
   {!rows.length&&<p className="text-sm text-muted-foreground">Geen bezichtigingen binnen deze selectie.</p>}
   {rows.map(v=>{
     const k=lookup.get(v.object_pipeline_id);
     return <article key={v.id} className="rounded-lg border p-3 space-y-1">
       <div className="flex justify-between gap-2 flex-wrap"><p className="font-medium">{k?.objectNaam??'Object niet beschikbaar'}</p><span className="text-xs text-muted-foreground">{STATUS_LABELS[v.status]}</span></div>
       <p className="text-sm">{k?.relatieNaam??'Kandidaat niet beschikbaar'}</p>
       <p className="text-sm">{toonBezoektijd(v.gepland_op)}</p>
       {v.doel&&<p className="text-sm text-muted-foreground">{v.doel}</p>}
       <details><summary className="cursor-pointer text-sm">Voorbereiding</summary><ul className="list-disc pl-5 text-sm">{v.checklist_snapshot.map(i=><li key={i.key}>{i.label}</li>)}</ul></details>
       <Button size="sm" variant="default" onClick={()=>onOpen(v.id)}>{v.status==='gepland'||v.status==='in_uitvoering'?'Open bezichtiging':'Bekijk verslag'}</Button>
       {v.status==='gepland'&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>{setBewerken(v);setTijd(amsterdamInvoer(v.gepland_op));setError('');}}>Herplannen</Button>}
     </article>;
   })}
   {bewerken&&<div className="space-y-2 border rounded-md p-3">
    <label className="block text-sm">Nieuwe datum en tijd (Nederland)<input type="datetime-local" value={tijd} onChange={e=>setTijd(e.target.value)} disabled={busy} className="w-full rounded-md border bg-background p-2"/></label>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-2"><Button disabled={busy||!tijd} onClick={opslaan}>{busy?'Opslaan…':'Wijziging opslaan'}</Button><Button disabled={busy} variant="outline" onClick={()=>setBewerken(null)}>Annuleren</Button></div>
   </div>}
 </section>;
}
