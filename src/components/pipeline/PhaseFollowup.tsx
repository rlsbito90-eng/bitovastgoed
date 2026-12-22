import {useState} from 'react';
import {Link} from 'react-router-dom';
import {Button} from '@/components/ui/button';
import {toast} from 'sonner';
import type {Taak} from '@/data/mock-data';
import {PHASE_ACTIONS,planObjectPhase,type ObjectMoveSnapshot} from '@/lib/pipeline/objectBoardMove';

/** Optional work plan, never a confirmation of an actual appointment/delivery/payment. */
export default function PhaseFollowup({snapshot,tasks,refresh}:{snapshot:ObjectMoveSnapshot;tasks:Taak[];refresh:()=>Promise<unknown>}){
 const [open,setOpen]=useState(false);
 const [action,setAction]=useState('');
 const [date,setDate]=useState('');
 const [time,setTime]=useState('');
 const [busy,setBusy]=useState(false);
 const options=PHASE_ACTIONS[snapshot.lane];
 const current=tasks.filter(t=>!t.softDeletedAt&&t.sourceKind==='commercial_pipeline_phase'&&t.sourceId===snapshot.id&&t.sourceSlot?.startsWith(snapshot.lane+':')&&!['afgerond','geannuleerd'].includes(t.status));
 return <div className="mt-1.5 space-y-1">
  {current.map(t=><Link className="block text-xs text-accent hover:underline" key={t.id} to={'/taken/'+t.id}>{t.titel} · {t.deadline} {t.deadlineTijd?.slice(0,5)}</Link>)}
  <Button size="sm" variant="ghost" type="button" className="h-7 px-1.5 text-xs text-muted-foreground" onClick={()=>setOpen(!open)} aria-expanded={open}>{open?'Sluiten':'Opvolging plannen'}</Button>
  {open&&<form className="space-y-2 rounded border border-border p-2" onSubmit={async e=>{
   e.preventDefault();if(busy)return;setBusy(true);
   try{await planObjectPhase(snapshot,action||options[0].id,date,time);setOpen(false);setDate('');setTime('');toast.success('Opvolging gepland');await refresh();}
   catch(err){toast.error(err instanceof Error?err.message:'Planning niet opgeslagen.');}finally{setBusy(false);}
  }}>
   <label className="block text-xs">Vervolgactie<select className="block w-full rounded border border-input bg-background p-1.5" value={action||options[0].id} onChange={e=>setAction(e.target.value)}>{options.map(o=><option value={o.id} key={o.id}>{o.label}</option>)}</select></label>
   <div className="grid gap-1.5"><label className="text-xs">Datum<input type="date" required className="block w-full min-w-0 rounded border border-input bg-background p-1.5" value={date} onChange={e=>setDate(e.target.value)}/></label>
   <label className="text-xs">Tijd<input type="time" required className="block w-full min-w-0 rounded border border-input bg-background p-1.5" value={time} onChange={e=>setTime(e.target.value)}/></label></div>
   <Button size="sm" type="submit" disabled={busy||!date||!time}>{busy?'Opslaan…':'Plannen'}</Button>
  </form>}
 </div>;
}
