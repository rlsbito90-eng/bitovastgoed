import {useState,useRef,useEffect} from 'react';
import {Button} from '@/components/ui/button';
import type {maakPlatformActivationClient,PlatformActivationStatus} from '@/lib/portal/agreementTemplateClient';
export default function ConnectPlatformActivation({client,disabled}:{client:ReturnType<typeof maakPlatformActivationClient>;disabled:boolean}){
 const [status,setStatus]=useState<PlatformActivationStatus|null>(null),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const seq=useRef(0),running=useRef(false);
 useEffect(()=>()=>{seq.current++;},[]);
 async function load(){
  const n=++seq.current;setBusy(true);setConfirm(false);setError('');
  try{const s=await client.status();if(n===seq.current)setStatus(s);}catch{if(n===seq.current){setStatus(null);setError('Activeringsstatus niet beschikbaar.');}}finally{if(n===seq.current)setBusy(false);}
 }
 const latest=status?.latest,current=status?.current;
 const canActivate=!!latest&&latest.releaseId!==current?.releaseId&&latest.versie===(current?.versie??0)+1&&(!current||!!current.releaseId);
 async function activate(){
  if(!canActivate||!latest||!confirm||busy||disabled||running.current)return;running.current=true;setBusy(true);setError('');setMessage('');const n=++seq.current;
  try{const v=await client.activate({actie:'activeren',releaseId:latest.releaseId,expectedTermsId:current?.voorwaardenId??null,hash:latest.hash,bevestigd:true});if(n===seq.current){setMessage('Actieve voorwaardenversie '+v.versie+' bevestigd.');await load();}}
  catch{if(n===seq.current){setStatus(null);setError('Activering niet bevestigd. Controleer opnieuw.');}}finally{running.current=false;if(n===seq.current)setBusy(false);}
 }
 return <section className="border-t pt-3 space-y-2" aria-label="Platform-NDA activeren"><div className="flex items-center justify-between gap-2 flex-wrap"><h3 className="font-medium text-sm">Activering voor investeerders</h3><Button size="sm" variant="outline" disabled={disabled||busy} onClick={()=>void load()}>Activeringsstatus laden</Button></div>
 <p className="text-xs text-muted-foreground">Afzonderlijke stap ná officiële vrijgave. Alleen voor de afgeschermde ontwikkelarchitectuur.</p>
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{message&&<p role="status" className="text-sm">{message}</p>}
 {status&&<><p className="text-sm">{current?.usable?'Actief: versie '+current.versie:'Geen bruikbare actieve versie'} · {latest?'Laatste officiële versie: '+latest.versie:'Geen officiële vrijgave'}</p>
 {canActivate&&<><p className="text-sm">Activering vereist dat bestaande publicaties opnieuw aan de actuele algemene NDA worden gekoppeld. Ontbrekende of verouderde koppelingen blokkeren toegang; eerdere bewijzen blijven intact.</p><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirm} disabled={disabled||busy} onChange={e=>setConfirm(e.target.checked)}/>Ik bevestig activering van de exact vrijgegeven, juridisch beoordeelde versie {latest?.versie}.</label><Button variant="outline" disabled={!confirm||busy||disabled} onClick={()=>void activate()}>NDA activeren</Button></>}
 {latest&&!canActivate&&latest.releaseId!==current?.releaseId&&<p className="text-sm">Versiereeks of bestaande koppeling vereist controle. Geen automatische omzetting.</p>}
 </>}
 </section>;
}
