import {useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {roleDraftCommand,validateRoleDraftResult,type RoleDraftClient,type RoleDraftResult} from '@/lib/portal/brokerageRoleDraftContract';
import {reviewRoleFeeSuggestion} from '@/lib/portal/brokerageRolePolicyReview';
type Choice={id:string;label:string};
type Side='onbekend'|'koper'|'verkoper';
type Props={objectId:string;sellers:readonly Choice[];client:RoleDraftClient;askingPrice:number|null;readOnly?:boolean};
const field='w-full rounded-md border bg-background p-2 text-sm';
/** Review component. Requires trusted scoped transport from its host.
 * No production provider or route is mounted in this increment. */
export default function BrokerageRoleDraftPanel(props:Props){
 return <Panel key={props.objectId} {...props}/>;
}
function Panel({objectId,sellers,client,askingPrice,readOnly=false}:Props){
 const [current,setCurrent]=useState<RoleDraftResult|null>(null);
 const [side,setSide]=useState<Side>('onbekend'),[seller,setSeller]=useState(''),[reason,setReason]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[uncertain,setUncertain]=useState(false),[notice,setNotice]=useState('');
 const lock=useRef(false),request=useRef<AbortController|null>(null);
 const currentSeller=sellers.some(s=>s.id===seller);
 const suggestion=reviewRoleFeeSuggestion(side,askingPrice);
 function apply(r:RoleDraftResult){setCurrent(r);setSide(r.proposedSide);setSeller(r.sellerId??'');setReason('');}
 useEffect(()=>{
  setCurrent(null);setSide('onbekend');setSeller('');setReason('');setBusy(false);setError('');setUncertain(false);setNotice('');
  return()=>{request.current?.abort();request.current=null;lock.current=false;};
 },[objectId,client]);
 const cmd=current?roleDraftCommand.safeParse({actie:'concept_registreren',objectId,expectedRevision:current.revision,proposedSide:side,sellerId:side==='onbekend'?null:seller,changeReason:reason.trim()}):null;
 const changed=!!current&&(current.proposedSide!==side||current.sellerId!==(side==='onbekend'?null:seller));
 async function run(save:boolean){
  if(lock.current||save&&(readOnly||uncertain||!changed||!cmd?.success||side!=='onbekend'&&!currentSeller))return;
  lock.current=true;const ctrl=new AbortController();request.current=ctrl;setBusy(true);setError('');setNotice('');
  const read={actie:'lezen' as const,objectId};
  try{
   if(save&&cmd?.success){
    const ack=validateRoleDraftResult(cmd.data,await client(cmd.data,ctrl.signal));
    if(ctrl.signal.aborted)return;
    const verified=validateRoleDraftResult(read,await client(read,ctrl.signal));
    if(ctrl.signal.aborted)return;
    if(verified.revision!==ack.revision||verified.proposedSide!==ack.proposedSide||verified.sellerId!==ack.sellerId||verified.changeReason!==ack.changeReason||verified.status!==ack.status)throw Error('Nacontrole');
    apply(verified);setUncertain(false);setNotice('Rolconcept opgeslagen en teruggelezen. Nog niet juridisch bevestigd.');
   }else{
    const r=validateRoleDraftResult(read,await client(read,ctrl.signal));
    if(!ctrl.signal.aborted){apply(r);if(uncertain)setNotice('Actuele rol teruggelezen. Controleer de geregistreerde versie voordat je verdergaat.');setUncertain(false);}
   }
  }catch{if(!ctrl.signal.aborted){setError(save?'Registratie of nacontrole niet bevestigd. Laad de actuele rol eerst opnieuw; niet opnieuw indienen.':'Rolconcept niet beschikbaar.');if(save){setUncertain(true);setCurrent(null);}}}
  finally{if(request.current===ctrl){setBusy(false);lock.current=false;}}
 }
 return <section className="rounded-md border p-3 space-y-3 min-w-0" aria-label="Bemiddelingsrol en courtage">
  <h3 className="font-semibold">Bemiddelingsrol &amp; courtage</h3>
  <p className="text-xs text-muted-foreground">Interne conceptkeuze. Deze registratie creëert geen opdracht, feeafspraak of publicatierecht.</p>
  <Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>void run(false)}>{current?'Rol vernieuwen':'Rol laden'}</Button>
  {error&&<p role="alert" className="text-sm">{error}</p>}
  {notice&&<p role="status" className="text-sm">{notice}</p>}
  {current&&<>
   <p className="text-sm">{current.revision===0?'Nog niet ingesteld':'Concept · versie '+current.revision}</p>
   <fieldset disabled={busy||readOnly||uncertain} className="space-y-2"><legend className="text-sm font-medium">Voorgestelde bemiddelingsrol</legend>
    {([['onbekend','Nog overeen te komen'],['koper','Kopersbemiddeling · verkoper biedt kosteloos aan'],['verkoper','Verkopersbemiddeling · verkoper betaalt courtage']] as const).map(([v,label])=><label key={v} className="flex items-start gap-2 text-sm"><input type="radio" name={'role-'+objectId} value={v} checked={side===v} onChange={()=>{setSide(v);if(v==='onbekend')setSeller('');}}/>{label}</label>)}
   </fieldset>
   {side!=='onbekend'&&<><label className="block text-sm">Verkopende partij<select className={field} disabled={busy||readOnly||uncertain} value={currentSeller?seller:''} onChange={e=>setSeller(e.target.value)}><option value="">Selecteer verkoper/eigenaar</option>{sellers.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
    {seller&&!currentSeller&&<p role="alert" className="text-xs">De opgeslagen partij behoort niet meer tot de actuele dossierselectie.</p>}
    <div className="rounded border p-2 text-sm"><p>Beoogde betaler: {side==='koper'?'koper':'verkoper'}</p><p>{suggestion?'Staffeladvies: '+(suggestion.percentageBp/100).toLocaleString('nl-NL')+'% excl. btw':'Geen staffeladvies beschikbaar'}</p><p className="text-xs text-muted-foreground">Geen overeengekomen fee. Bestaande commerciële afspraken blijven ongewijzigd.</p></div>
   </>}
   {current.revision>0&&changed&&<p className="text-xs">Een nieuwe rolkeuze is alleen een conceptwijziging. Eerdere afspraken blijven bestaan; herbeoordeling is noodzakelijk.</p>}
   <label className="block text-sm">Reden rolkeuze<textarea className={field} rows={2} maxLength={1000} value={reason} disabled={busy||readOnly||uncertain} onChange={e=>setReason(e.target.value)}/></label>
   {!readOnly&&<Button type="button" size="sm" disabled={busy||uncertain||!changed||!cmd?.success||side!=='onbekend'&&!currentSeller} onClick={()=>void run(true)}>Conceptrol registreren</Button>}
  </>}
 </section>;
}
