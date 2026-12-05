import { useState } from 'react';
import { CalendarDays, Clock, Search, ChevronRight } from 'lucide-react';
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
   <header className="flex items-start gap-3"><span className="shrink-0 rounded-xl bg-primary/10 p-3 text-primary"><CalendarDays className="h-5 w-5" aria-hidden="true"/></span><div><h2 className="text-lg font-semibold">Bezichtigingen</h2><p className="text-sm text-muted-foreground">Afspraken, openstaande acties en historie.</p></div></header>
   <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted/50 p-1.5 sm:grid-cols-4" aria-label="Filter bezichtigingen">
   {filters.map(f=><Button key={f.key} variant={filter===f.key?'default':'outline'} size="sm" className="min-h-10 whitespace-normal text-xs sm:text-sm" onClick={()=>setFilter(f.key)} aria-pressed={filter===f.key}>{f.label} ({filterBezoeken(bezoeken,f.key,nu).length})</Button>)}
   </div>
   <label className="block space-y-1.5 text-sm font-medium">Zoek in bezichtigingen<span className="relative block"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden="true"/><input className="w-full min-h-11 rounded-lg border bg-background pl-9 pr-3 py-2 text-base sm:text-sm" placeholder="Object of kandidaat" value={zoek} onChange={e=>setZoek(e.target.value)}/></span></label>
   {!rows.length&&<div className="rounded-xl border border-dashed p-6 text-center"><CalendarDays className="mx-auto mb-2 h-6 w-6 text-muted-foreground" aria-hidden="true"/><p className="text-sm text-muted-foreground">Geen bezichtigingen binnen deze selectie.</p></div>}
   {rows.map(v=>{
     const k=lookup.get(v.object_pipeline_id);
     return <article key={v.id} className="min-w-0 rounded-xl border bg-card p-4 space-y-3">
       <div className="flex justify-between gap-2 flex-wrap"><p className="min-w-0 break-words font-semibold">{k?.objectNaam??'Object niet beschikbaar'}</p><span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">{STATUS_LABELS[v.status]}</span></div>
       <p className="text-sm">{k?.relatieNaam??'Kandidaat niet beschikbaar'}</p>
       <p className="flex items-center gap-2 text-sm font-medium"><Clock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true"/>{toonBezoektijd(v.gepland_op)}</p>
       {v.doel&&<p className="text-sm text-muted-foreground">{v.doel}</p>}
       <details className="rounded-lg bg-muted/30 p-3"><summary className="cursor-pointer text-sm font-medium">Voorbereiding</summary><ul className="list-disc pl-5 text-sm">{v.checklist_snapshot.map(i=><li key={i.key}>{i.label}</li>)}</ul></details>
       <div className="flex flex-wrap gap-2 pt-1"><Button size="sm" className="min-h-10" variant="default" onClick={()=>onOpen(v.id)}>{v.status==='gepland'||v.status==='in_uitvoering'?'Open bezichtiging':'Bekijk verslag'}<ChevronRight className="ml-1 h-4 w-4" aria-hidden="true"/></Button>
       {v.status==='gepland'&&<Button size="sm" className="min-h-10" variant="outline" disabled={busy} onClick={()=>{setBewerken(v);setTijd(amsterdamInvoer(v.gepland_op));setError('');}}>Herplannen</Button>}</div>
     </article>;
   })}
   {bewerken&&<div className="space-y-3 border rounded-xl bg-muted/30 p-4">
    <label className="block text-sm">Nieuwe datum en tijd (Nederland)<input type="datetime-local" value={tijd} onChange={e=>setTijd(e.target.value)} disabled={busy} className="w-full min-w-0 min-h-11 rounded-lg border bg-background p-3"/></label>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-2"><Button disabled={busy||!tijd} onClick={opslaan}>{busy?'Opslaan…':'Wijziging opslaan'}</Button><Button disabled={busy} variant="outline" onClick={()=>setBewerken(null)}>Annuleren</Button></div>
   </div>}
 </section>;
}
