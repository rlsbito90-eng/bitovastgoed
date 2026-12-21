import {useEffect,useState} from 'react';
import {Button} from '@/components/ui/button';
import {readDeliveryPlans,saveDeliveryPlan,type DeliveryPlan} from '@/lib/pipeline/pipelineV2Repository';
import type {Deal,ObjectVastgoed} from '@/data/mock-data';
const eligible=new Set(['preferred_bidder','loi','due_diligence','koopovereenkomst','closing']);
const confirmed=new Set(['koopovereenkomst','closing']);
export default function DealDeliveryPlanningPanel({deal,object,stageSlug,refresh}:{deal:Deal;object?:ObjectVastgoed;stageSlug?:string;refresh:()=>Promise<void>}){
 const [rows,setRows]=useState<DeliveryPlan[]|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [day,setDay]=useState(''),[time,setTime]=useState(''),[certainty,setCertainty]=useState<'internal'|'confirmed'>('internal');
 const active=rows?.find(r=>r.state==='planned');
 const install=(history:DeliveryPlan[])=>{setRows(history);const plan=history.find(r=>r.state==='planned');setDay(plan?.delivery_date??'');setTime(plan?.delivery_time.slice(0,5)??'');setCertainty(plan?.certainty??'internal')};
 useEffect(()=>{let alive=true;setRows(null);setError('');readDeliveryPlans(deal.id).then(r=>{if(alive)install(r)}).catch(()=>{if(alive)setError('Leveringsplanning niet beschikbaar.')});return()=>{alive=false}},[deal.id]);
 const writable=rows!==null&&!!object&&Number.isSafeInteger(object.pipelineRevision)&&!object.isArchived&&!object.archivedAt&&!object.softDeletedAt&&['beschikbaar','onder_optie','te_beoordelen','verkocht'].includes(object.status)&&!deal.isArchived&&!deal.archivedAt&&!deal.softDeletedAt&&['onderhandeling','closing'].includes(deal.fase)&&eligible.has(stageSlug??'');
 if(!writable&&rows?.length===0)return null;
 const save=async()=>{
  if(!writable||!object||busy||error)return;
  setBusy(true);
  try{await saveDeliveryPlan({objectId:object.id,dealId:deal.id,revision:object.pipelineRevision!,previous:active?.id??null,day,time,certainty,requestId:crypto.randomUUID()});install(await readDeliveryPlans(deal.id));await refresh();}
  catch(e){setError((e as {message?:string})?.message??'Planning niet bevestigd. Laad het dossier opnieuw.');}
  finally{setBusy(false);}
 };
 return <section className="rounded-lg border border-border p-3 space-y-3" aria-label="Leveringsplanning">
  <h2 className="text-sm font-semibold">Leveringsplanning</h2>
  {!rows&&!error&&<p role="status" className="text-xs text-muted-foreground">Planning laden…</p>}
  {active&&<p className="text-xs text-muted-foreground">Actief: {active.delivery_date} · {active.delivery_time.slice(0,5)} · {active.certainty==='confirmed'?'Bevestigde afspraak':'Beoogde levering'}</p>}
  {writable&&<><div className="grid gap-2 sm:grid-cols-3">
   <label className="text-xs">Datum<input type="date" aria-label="Leveringsdatum" value={day} onChange={e=>setDay(e.target.value)} disabled={busy||!!error} className="block w-full rounded border border-input bg-background p-2"/></label>
   <label className="text-xs">Tijd<input type="time" aria-label="Leveringstijd" value={time} onChange={e=>setTime(e.target.value)} disabled={busy||!!error} className="block w-full rounded border border-input bg-background p-2"/></label>
   <label className="text-xs">Zekerheid<select aria-label="Zekerheid leveringsplanning" value={certainty} onChange={e=>setCertainty(e.target.value as 'internal'|'confirmed')} disabled={busy||!!error} className="block w-full rounded border border-input bg-background p-2"><option value="internal">Beoogde levering</option>{confirmed.has(stageSlug??'')&&<option value="confirmed">Bevestigde afspraak</option>}</select></label>
  </div><p className="text-xs text-muted-foreground">Maakt alleen interne taken voor 7 dagen, 1 dag en het leveringsmoment (indien nog toekomstig). Geen automatische levering of betaling.</p>
  <Button size="sm" disabled={busy||!!error||!day||!time||(certainty==='confirmed'&&!confirmed.has(stageSlug??''))} onClick={()=>void save()}>{active?'Planning wijzigen':'Planning vastleggen'}</Button></>}
  {rows?.some(r=>r.state==='review')&&<p className="text-xs text-warning">Eerdere bevestigde afspraak ter beoordeling; herinneringen zijn gestopt. Controleer zelf de werkelijke afspraak.</p>}
  {!!rows?.filter(r=>r.state!=='planned').length&&<details className="text-xs text-muted-foreground"><summary>Planningshistorie</summary>{rows.filter(r=>r.state!=='planned').map(r=><p key={r.id}>{r.delivery_date} {r.delivery_time.slice(0,5)} · {r.stop_reason??r.state}</p>)}</details>}
  {error&&<p role="alert" className="text-xs text-destructive">{error} <button type="button" className="underline" onClick={()=>{setError('');readDeliveryPlans(deal.id).then(install).catch(()=>setError('Planning niet beschikbaar'))}}>Opnieuw laden</button></p>}
 </section>;
}
