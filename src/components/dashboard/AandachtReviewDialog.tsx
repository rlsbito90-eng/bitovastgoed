import {useState} from 'react';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {localDateKey} from '@/lib/tasks/workView';
import type {AandachtItem} from '@/lib/dashboard/aandacht';
import {reviewDatumGeldig,type AandachtReview} from '@/lib/dashboard/aandachtReview';

export default function AandachtReviewDialog({item,mode,onClose,onSave}:{item:AandachtItem;mode:'wachten'|'uitgesteld';onClose:()=>void;onSave:(r:AandachtReview)=>Promise<void>}){
 const morgen=new Date();morgen.setDate(morgen.getDate()+1);
 const [datum,setDatum]=useState(localDateKey(morgen)),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const valid=reviewDatumGeldig(item,datum,new Date())&&!!reason.trim()&&reason.length<=300;
 return <Dialog open onOpenChange={open=>{if(!open&&!busy)onClose();}}>
  <DialogContent>
   <DialogHeader><DialogTitle>{mode==='wachten'?'Wachten op reactie':'Tijdelijk uitstellen'}</DialogTitle><DialogDescription>{item.titel} · {item.label}. Verschijnt opnieuw op de controledatum of eerder als de situatie verandert.</DialogDescription></DialogHeader>
   <form className="space-y-3" onSubmit={async e=>{e.preventDefault();if(!valid||busy||!item.beoordeling)return;setBusy(true);setError('');try{await onSave({objectId:item.objectId,sleutel:item.beoordeling.sleutel,mode,reviewOn:datum,reason:reason.trim()});onClose();}catch{setError('Opslag niet bevestigd. Controleer het overzicht voordat je opnieuw probeert.');}finally{setBusy(false);}}}>
    <Label htmlFor="review-on">Opnieuw beoordelen op</Label>
    <div className="flex flex-wrap gap-2">{[1,3,7].map(n=>{const d=new Date();d.setDate(d.getDate()+n);const v=localDateKey(d);return <Button key={n} type="button" size="sm" variant={datum===v?'default':'outline'} disabled={busy||!reviewDatumGeldig(item,v,new Date())} onClick={()=>setDatum(v)}>{n===1?'Morgen':n+' dagen'}</Button>})}</div>
    <Input id="review-on" type="date" value={datum} min={localDateKey(morgen)} disabled={busy} onChange={e=>setDatum(e.target.value)}/>
    <Label htmlFor="review-reason">{mode==='wachten'?'Op wie of wat wacht je?':'Reden'}</Label>
    <Input id="review-reason" maxLength={300} value={reason} onChange={e=>setReason(e.target.value)} disabled={busy} required/>
    {item.beoordeling?.uitersteReview&&<p className="text-xs text-muted-foreground">Controledatum vóór {item.beoordeling.uitersteReview}.</p>}
    {!reviewDatumGeldig(item,datum,new Date())&&<p className="text-sm text-warning">Kies een geldige datum vóór een bestaande deadline. Urgente signalen kun je niet uitstellen.</p>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose} disabled={busy}>Annuleren</Button><Button disabled={!valid||busy}>{busy?'Opslaan…':'Bevestigen'}</Button></div>
   </form>
  </DialogContent>
 </Dialog>;
}
