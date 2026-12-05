import { useState } from 'react';
import { CalendarDays, Clock, Search, ChevronRight, CalendarClock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { filterBezoeken,STATUS_LABELS,TYPE_LABELS,amsterdamInvoer,amsterdamNaarIso,type Bezoek,type BezoekFilter,type KandidaatOptie } from '@/lib/bezichtigingen/planning';
const filters:{key:BezoekFilter;label:string}[]=[{key:'aankomend',label:'Aankomend'},{key:'aandacht',label:'Aandacht nodig'},{key:'historie',label:'Historie'},{key:'alles',label:'Alles'}];
type Props={bezoeken:Bezoek[];kandidaten:KandidaatOptie[];onHerplan:(id:string,tijd:string,revisie:number)=>Promise<void>;onOpen:(id:string)=>void;nu?:string};
const dayFormat=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',weekday:'long',day:'numeric',month:'long',year:'numeric'});
const timeFormat=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',hour:'2-digit',minute:'2-digit'});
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
   return (k?k.objectNaam+' '+k.relatieNaam:'Kandidaat niet beschikbaar').toLowerCase().includes(zoek.trim().toLowerCase());
 });
 const groups=new Map<string,Bezoek[]>();
 for(const v of rows){const day=dayFormat.format(new Date(v.gepland_op));const items=groups.get(day)??[];items.push(v);groups.set(day,items);}
 async function opslaan(){
   if(!bewerken||busy)return;
   setBusy(true);setError('');
   try{await onHerplan(bewerken.id,amsterdamNaarIso(tijd),bewerken.revisie);setBewerken(null);}
   catch(e){setError(e instanceof Error?e.message:'Herplannen mislukt.');}
   finally{setBusy(false);}
 }
 return <section className="min-w-0 overflow-hidden rounded-xl border bg-card">
   <div className="grid grid-cols-2 gap-px border-b bg-border sm:grid-cols-4" aria-label="Filter bezichtigingen">
   {filters.map(f=><button type="button" key={f.key} className={'min-h-[76px] bg-card px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring '+(filter===f.key?'border-b-2 border-primary bg-muted/40':'border-b-2 border-transparent hover:bg-muted/30')} onClick={()=>setFilter(f.key)} aria-label={f.label+' ('+filterBezoeken(bezoeken,f.key,nu).length+')'} aria-pressed={filter===f.key}><span className="block text-xs font-medium text-muted-foreground">{f.label}</span><span className="mt-1 block text-2xl font-semibold tabular-nums">{filterBezoeken(bezoeken,f.key,nu).length}</span></button>)}
   </div>
   <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center sm:justify-between">
     <div><h2 className="text-sm font-semibold">Afsprakenlijst</h2><p className="text-xs text-muted-foreground">{rows.length} {rows.length===1?'registratie':'registraties'}</p></div>
     <label className="relative block w-full sm:max-w-xs"><span className="sr-only">Zoek in bezichtigingen</span><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden="true"/><input className="w-full min-h-10 rounded-lg border bg-background/70 pl-9 pr-3 py-2 text-base sm:text-sm" placeholder="Zoek object of kandidaat" value={zoek} onChange={e=>setZoek(e.target.value)}/></label>
   </div>
   {!rows.length&&<div className="p-10 text-center"><CalendarDays className="mx-auto mb-3 h-7 w-7 text-muted-foreground" aria-hidden="true"/><p className="font-medium">Geen bezichtigingen binnen deze selectie.</p><p className="mt-1 text-sm text-muted-foreground">Wijzig de selectie of plan een afspraak.</p></div>}
   {Array.from(groups.entries()).map(([day,items])=><div key={day}>
    <h3 className="border-b bg-muted/45 px-4 py-2 text-xs font-semibold capitalize tracking-wide text-muted-foreground">{day}</h3>
    <div className="divide-y">
     {items.map(v=>{
      const k=lookup.get(v.object_pipeline_id);
      const active=v.status==='gepland'||v.status==='in_uitvoering';
      return <article key={v.id} className="min-w-0 px-4 py-4">
       <div className="grid min-w-0 gap-3 sm:grid-cols-[64px_minmax(0,1fr)_auto] sm:items-center">
        <p className="flex items-center gap-2 text-sm font-semibold tabular-nums"><Clock className="h-4 w-4 text-muted-foreground" aria-hidden="true"/>{timeFormat.format(new Date(v.gepland_op))}</p>
        <div className="min-w-0">
         <p className="break-words font-semibold leading-snug">{k?.objectNaam??'Object niet beschikbaar'}</p>
         <p className="mt-1 break-words text-sm text-muted-foreground">{k?.relatieNaam??'Kandidaat niet beschikbaar'}</p>
         <div className="mt-2 flex flex-wrap items-center gap-2 text-xs"><span className="rounded-md border bg-background px-2 py-1 font-medium">{STATUS_LABELS[v.status]}</span><span className="text-muted-foreground">{TYPE_LABELS[v.vastgoedtype]}</span></div>
        </div>
        <div className="flex flex-wrap gap-2 sm:justify-end">
         <Button size="sm" className="min-h-10" variant="default" onClick={()=>onOpen(v.id)}>{active?'Open bezichtiging':'Bekijk verslag'}<ChevronRight className="ml-1 h-4 w-4" aria-hidden="true"/></Button>
         {v.status==='gepland'&&<Button size="sm" className="min-h-10" variant="ghost" disabled={busy} onClick={()=>{setBewerken(v);setTijd(amsterdamInvoer(v.gepland_op));setError('');}}><CalendarClock className="mr-1 h-4 w-4" aria-hidden="true"/>Herplannen</Button>}
        </div>
       </div>
       {v.doel&&<p className="mt-2 break-words text-sm text-muted-foreground sm:ml-[76px]">{v.doel}</p>}
       <details className="mt-2 sm:ml-[76px]"><summary className="cursor-pointer text-xs font-medium text-muted-foreground">Voorbereiding · {v.checklist_snapshot.length} punten</summary><ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{v.checklist_snapshot.map(i=><li key={i.key}>{i.label}</li>)}</ul></details>
       {bewerken?.id===v.id&&<div className="mt-3 space-y-3 rounded-lg border bg-muted/30 p-4">
        <label className="block text-sm">Nieuwe datum en tijd (Nederland)<input type="datetime-local" value={tijd} onChange={e=>setTijd(e.target.value)} disabled={busy} className="mt-1 w-full min-w-0 min-h-11 rounded-lg border bg-background p-3"/></label>
        {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-2"><Button disabled={busy||!tijd} onClick={opslaan}>{busy?'Opslaan…':'Wijziging opslaan'}</Button><Button disabled={busy} variant="outline" onClick={()=>setBewerken(null)}>Annuleren</Button></div>
       </div>}
      </article>
     })}
    </div>
   </div>)}
 </section>;
}
