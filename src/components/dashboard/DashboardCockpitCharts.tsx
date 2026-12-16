import { Link } from 'react-router-dom';
import { formatCurrencyCompact } from '@/data/mock-data';
import type { lopendeFaseVerdeling } from '@/lib/dashboard/cockpit';

const maanden=['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];
export default function DashboardCockpitCharts({courtage,jaar,maand,fases}:{courtage:number[]|null;jaar:number;maand:number;fases:ReturnType<typeof lopendeFaseVerdeling>|null}){
 const bedragen=courtage?.slice(0,maand+1)??[];
 const maxFee=Math.max(1,...bedragen);
 const maxFase=Math.max(1,...(fases??[]).map(f=>f.aantal));
 return <div className="grid gap-3 lg:grid-cols-2 items-start">
  <section className="section-card overflow-hidden">
   <header className="section-header"><div><h2 className="section-title">Courtageontwikkeling</h2><p className="text-xs text-muted-foreground">Gerealiseerd in {jaar} · per maand</p></div><Link className="section-link" to="/rapportage">Rapportage</Link></header>
   {courtage===null?<p className="px-4 py-3 text-sm text-muted-foreground">Courtagegegevens niet beschikbaar.</p>:<div className="px-4 py-3 space-y-1">
    {bedragen.map((bedrag,i)=><div key={i} className="grid grid-cols-[2rem,minmax(0,1fr),6rem] items-center gap-2 text-xs"><span className="text-muted-foreground">{maanden[i]}</span><div className="h-2 rounded-full bg-muted" aria-hidden="true"><div className="h-2 rounded-full bg-accent" style={{width:100*bedrag/maxFee+'%'}}/></div><span className="text-right tabular-nums">{formatCurrencyCompact(bedrag)}</span></div>)}
    <p className="pt-2 text-xs text-muted-foreground">Gerealiseerd is niet hetzelfde als ontvangen betaling.</p>
   </div>}
  </section>
  <section className="section-card overflow-hidden">
   <header className="section-header"><div><h2 className="section-title">Commerciële pipeline</h2><p className="text-xs text-muted-foreground">Lopende transacties · één per object</p></div><Link className="section-link" to="/pipeline">Pipeline</Link></header>
   {fases===null?<p className="px-4 py-3 text-sm text-muted-foreground">Trajectgegevens niet beschikbaar.</p>:!fases.length?<p className="px-4 py-3 text-sm text-muted-foreground">Geen lopende transacties.</p>:<div className="px-4 py-3 space-y-2">{fases.map(f=><div key={f.fase}><div className="flex justify-between gap-2 text-xs"><span>{f.label}</span><strong className="tabular-nums">{f.aantal}</strong></div><div className="h-2 rounded-full bg-muted mt-1" aria-hidden="true"><div className="h-2 rounded-full bg-accent" style={{width:100*f.aantal/maxFase+'%'}}/></div></div>)}</div>}
  </section>
 </div>;
}
