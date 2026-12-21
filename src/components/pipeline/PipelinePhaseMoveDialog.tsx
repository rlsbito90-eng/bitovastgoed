import {useState,useRef} from 'react';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle,DialogFooter} from '@/components/ui/dialog';
export type MoveDraft={rowId:string;objectId:string;revision:number; title:string;lane:string;targetLane:string;options:{value:string;label:string}[]};
export default function PipelinePhaseMoveDialog({draft,onClose,onConfirm}:{draft:MoveDraft;onClose:()=>void;onConfirm:(target:string,reason:string,requestId:string)=>Promise<void>}){
 const [target,setTarget]=useState(draft.options.length===1?draft.options[0].value:''),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const request=useRef<string|null>(null);
 const submit=async()=>{
  if(!target||reason.trim().length<3||busy||error)return;
  // Same request ID throughout this dialog; do not generate a second write after uncertain outcome.
  request.current??=crypto.randomUUID();setBusy(true);
  try{await onConfirm(target,reason,request.current);onClose();}
  catch(e){setError((e as {message?:string})?.message||'Fasewijziging niet bevestigd. Laad het dossier opnieuw.');}
  finally{setBusy(false);}
 };
 return <Dialog open onOpenChange={v=>{if(!v&&!busy)onClose()}}><DialogContent className="max-w-md">
  <DialogHeader><DialogTitle>Fase wijzigen</DialogTitle><DialogDescription>{draft.title} · {draft.lane}. Kies de werkelijke mijlpaal. Alleen de server kan de wijziging bevestigen.</DialogDescription></DialogHeader>
  <label className="space-y-1 text-sm"><span>Mijlpaal</span><select aria-label="Mijlpaal" value={target} disabled={busy||!!error} onChange={e=>setTarget(e.target.value)} className="w-full rounded-md border border-input bg-background p-2"><option value="">Selecteer…</option>{draft.options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
  <label className="space-y-1 text-sm"><span>Reden</span><textarea aria-label="Reden fasewijziging" value={reason} onChange={e=>setReason(e.target.value)} disabled={busy||!!error} maxLength={500} className="w-full rounded-md border border-input bg-background p-2"/></label>
  <p className="text-xs text-muted-foreground">Achterhaalde fasegebonden herinneringen vervallen volgens de serverregels. Bevestigde afspraken en contractuele deadlines blijven behouden totdat je ze expliciet afhandelt.</p>
  {error&&<p role="alert" className="text-xs text-destructive">{error}. Sluit en laad opnieuw voordat je verdergaat.</p>}
  <DialogFooter><Button variant="outline" disabled={busy} onClick={onClose}>Annuleren</Button><Button disabled={!target||reason.trim().length<3||busy||!!error} onClick={()=>void submit()}>Bevestig fase</Button></DialogFooter>
 </DialogContent></Dialog>;
}
