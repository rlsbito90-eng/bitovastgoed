import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, ChevronRight } from 'lucide-react';
import { fmtEur, fmtBidDeadline } from '@/lib/biedingen/format';
import { BIEDING_RICHTING_LABELS } from '@/lib/biedingen/types';
import type { komendeBodGeldigheid } from '@/lib/dashboard/cockpit';

export default function DashboardCockpitSignals({overzicht,status,relatieNaam}:{overzicht:ReturnType<typeof komendeBodGeldigheid>;status:'laden'|'fout'|'klaar';relatieNaam:(id:string)=>string|null}){
 const [alles,setAlles]=useState(false);
 const {items,ongeldigeRegistraties}=overzicht;
 return <section className="section-card overflow-hidden" aria-label="Geldigheid biedingen">
  <header className="section-header"><div><h2 className="section-title flex items-center gap-2"><CalendarClock className="h-4 w-4 text-accent"/>Biedingen · geldigheid</h2><p className="text-xs text-muted-foreground">Vandaag en komende 6 dagen · Nederlandse tijd</p></div><strong className="text-xl tabular-nums text-accent">{status==='klaar'?items.length:'—'}</strong></header>
  {status!=='klaar'?<p role="status" className="px-4 py-3 text-sm text-muted-foreground">{status==='laden'?'Biedingen laden…':'Geldigheid niet beschikbaar.'}</p>:<>
   {ongeldigeRegistraties>0&&<p role="status" className="px-4 py-2 text-xs text-warning">{ongeldigeRegistraties} ongeldige datum-/tijdregistratie(s), controle nodig.</p>}
   {!items.length?<p className="px-4 py-3 text-sm text-muted-foreground">Geen geregistreerde open biedingen die binnen deze periode verlopen.</p>:<div className="divide-y divide-border/60">{(alles?items:items.slice(0,3)).map(b=><Link key={b.id} to={'/objecten/'+b.objectId} className="flex items-start gap-3 justify-between px-4 py-2.5 hover:bg-muted/30"><div className="min-w-0"><p className="text-sm font-medium break-words">{b.objectTitel}</p><p className="text-xs text-muted-foreground break-words">{[relatieNaam(b.relatieId),BIEDING_RICHTING_LABELS[b.richting],b.bedrag!=null?fmtEur(b.bedrag):null].filter(Boolean).join(' · ')}</p><p className="text-xs font-medium text-warning">{fmtBidDeadline(b)}</p></div><ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground"/></Link>)}</div>}
   {items.length>3&&<button type="button" aria-expanded={alles} className="px-4 py-2 text-xs text-accent" onClick={()=>setAlles(v=>!v)}>{alles?'Toon minder':'Toon alle ('+items.length+')'}</button>}
  </>}
 </section>;
}
