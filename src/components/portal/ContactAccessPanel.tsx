import {useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import type {maakContactControlClient,ContactControlState,ContactControlResult} from '@/lib/portal/contactControlClient';
type Client=ReturnType<typeof maakContactControlClient>;
export default function ContactAccessPanel({client,relatieId,contactpersoonId,disabled,onChanged}:{client:Client;relatieId:string;contactpersoonId:string;disabled?:boolean;onChanged:(result:ContactControlResult)=>void}){
 const [state,setState]=useState<ContactControlState|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState(''),[reason,setReason]=useState(''),[confirm,setConfirm]=useState(false),[reload,setReload]=useState(0);
 const sequence=useRef(0),locked=useRef(false);
 useEffect(()=>{
  const ctrl=new AbortController(),n=++sequence.current;
  setBusy(true);setError('');setState(null);setConfirm(false);setReason('');
  void client.read(relatieId,contactpersoonId,ctrl.signal).then(result=>{if(n===sequence.current&&!ctrl.signal.aborted)setState(result);}).catch(()=>{if(n===sequence.current&&!ctrl.signal.aborted)setError('Contacttoegang kan niet worden gecontroleerd.');}).finally(()=>{if(n===sequence.current&&!ctrl.signal.aborted)setBusy(false);});
  return()=>{ctrl.abort();sequence.current++;};
 },[client,relatieId,contactpersoonId,reload]);
 async function change(){
  if(!state||!confirm||!reason.trim()||busy||disabled||locked.current||state.relatieId!==relatieId||state.contactpersoonId!==contactpersoonId)return;
  const n=sequence.current;locked.current=true;setBusy(true);setError('');
  try{
   const result=await client.change(state,!state.geblokkeerd,reason.trim());
   if(n===sequence.current){setConfirm(false);setReason('');setState(null);setReload(v=>v+1);onChanged(result);}
  }catch{if(n===sequence.current){setState(null);setConfirm(false);setError('Wijziging niet bevestigd. Controleer de actuele status voordat je opnieuw probeert.');}}
  finally{locked.current=false;if(n===sequence.current)setBusy(false);}
 }
 return <section className="rounded-md border p-3 space-y-3" aria-label="Connect-contacttoegang">
  <h3 className="text-sm font-semibold">Contacttoegang tot Bito Connect</h3>
  <p className="text-xs text-muted-foreground">Deze instelling geldt voor de gekoppelde contactpersoon binnen deze CRM-relatie, niet voor de volledige relatie of het interne CRM.</p>
  {busy&&!state&&<p role="status" className="text-sm">Contacttoegang controleren…</p>}
  {error&&<><p role="alert" className="text-sm text-destructive">{error}</p><Button variant="outline" size="sm" disabled={busy||disabled} onClick={()=>setReload(n=>n+1)}>Contactstatus vernieuwen</Button></>}
  {state&&<>
   <p className="text-sm font-medium">{state.geblokkeerd?'Contacttoegang geblokkeerd':'Geen contactblokkade'}</p>
   <p className="text-sm">Goedgekeurde gekoppelde accounts: {state.goedgekeurd}</p>
   {!confirm?<Button type="button" size="sm" variant={state.geblokkeerd?'outline':'destructive'} disabled={busy||disabled} onClick={()=>setConfirm(true)}>{state.geblokkeerd?'Contactblokkade opheffen':'Contacttoegang blokkeren'}</Button>:
    <div className="space-y-2" role="group" aria-label="Bevestig contacttoegang">
     <p className="text-sm">{state.geblokkeerd?'Opheffen van de blokkade heractiveert geen accounts. Herbeoordeling blijft vereist.':'Alle goedgekeurde accounts voor deze contactkoppeling worden opgeschort. Ook nieuwe goedkeuring wordt geblokkeerd.'}</p>
     <label className="block text-sm" htmlFor="contact-control-reason">Reden van wijziging (verplicht)</label>
     <textarea id="contact-control-reason" className="w-full rounded-md border bg-background p-2 text-sm" maxLength={500} value={reason} disabled={busy||disabled} onChange={e=>setReason(e.target.value)}/>
     <div className="flex flex-wrap gap-2"><Button type="button" size="sm" disabled={busy||disabled||!reason.trim()} variant={state.geblokkeerd?'default':'destructive'} onClick={()=>void change()}>{busy?'Verwerken…':'Contactwijziging bevestigen'}</Button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>{setConfirm(false);setReason('');}}>Annuleren</Button></div>
    </div>}
  </>}
 </section>;
}
