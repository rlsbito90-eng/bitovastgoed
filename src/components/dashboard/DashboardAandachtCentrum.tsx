import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing } from 'lucide-react';
import type { AandachtItem } from '@/lib/dashboard/aandacht';
import type { ActionRow, ActionState } from '@/lib/dashboard/actionCenter';
const tabs: {key:ActionState;label:string}[]=[{key:'required',label:'Actie nodig'},{key:'planned',label:'Gepland'},{key:'waiting',label:'Wacht op reactie'},{key:'parked',label:'Geparkeerd'}];
export default function DashboardAandachtCentrum({rows,legacy,onPlan}:{rows:ActionRow[];legacy:AandachtItem[];onPlan:(item:AandachtItem)=>void}){
  const [tab,setTab]=useState<ActionState>('required');
  const [all,setAll]=useState(false);
  const filtered=rows.filter(r=>r.state===tab);
  return <section className="section-card overflow-hidden" data-testid="dashboard-aandacht-centrum">
    <header className="section-header"><div><h2 className="section-title flex items-center gap-2"><BellRing className="h-4 w-4 text-accent"/>Commercieel actiecentrum</h2><p className="text-xs text-muted-foreground">Signalen per bron; gekoppelde taken tellen niet opnieuw als werk.</p></div><Link className="section-link" to="/objecten">Objecten</Link></header>
    <div className="flex flex-wrap gap-1 px-4 py-2 border-b border-border" aria-label="Actiestatus">
      {tabs.map(t=><button type="button" key={t.key} aria-pressed={tab===t.key} onClick={()=>{setTab(t.key);setAll(false);}} className={`rounded-md px-2 py-2 text-xs border ${tab===t.key?'border-accent text-accent':'border-transparent text-muted-foreground hover:bg-muted'}`}>{t.label} ({rows.filter(r=>r.state===t.key).length})</button>)}
    </div>
    {!filtered.length?<p className="px-4 py-4 text-sm text-muted-foreground">Geen signalen in deze status.</p>:<div className="divide-y divide-border/60">{(all?filtered:filtered.slice(0,5)).map(r=><div key={r.id} className="px-4 py-3">
      <Link to={`/objecten/${r.objectId}`} className="text-sm font-medium hover:underline">{r.title}</Link>
      <p className={`text-xs font-semibold ${r.hard?'text-warning':'text-accent'}`}>{r.label}{r.hard?' · Deadline verstreken':''}</p>
      <p className="text-xs text-muted-foreground break-words">{r.detail}</p>
      {r.verifyLink&&<p className="text-xs text-warning">Taakkoppeling controleren</p>}
      {r.id.startsWith('object:')&&legacy.some(i=>i.objectId===r.objectId&&['geen_activiteit','geen_kandidaat','on_hold'].includes(i.signaal))&&<button type="button" className="mr-3 text-xs text-accent hover:underline" onClick={()=>{const item=legacy.find(i=>i.objectId===r.objectId);if(item)onPlan(item);}}>Plannen</button>}
      {r.inWorklist?<p className="text-xs text-muted-foreground">In Mijn werkzaamheden</p>:r.taskId?<Link to="/taken" className="text-xs text-accent hover:underline">Naar taken</Link>:<Link to={`/objecten/${r.objectId}`} className="text-xs text-accent hover:underline">Bekijk dossier</Link>}
    </div>)}</div>}
    {filtered.length>5&&<button type="button" onClick={()=>setAll(v=>!v)} className="px-4 py-2 text-xs text-accent hover:underline">{all?'Toon minder':`Toon alle (${filtered.length})`}</button>}
  </section>;
}
