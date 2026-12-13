// Internal review component. Requires an explicitly injected profile port.
// No production provider, approval, official release, PDF or template write.
import {useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {makeLegalDraftPreview} from '@/lib/portal/legalDraftBundlePreview';
import {operatorFields,validateOperatorResult,saveOperatorConcept,type OperatorFields,type OperatorWorkspace,type OperatorPort} from '@/lib/portal/legalDraftBundleOperatorProfile';
import type {TemplateDraft} from '@/lib/portal/agreementTemplates';
const labels={legalName:'Juridische bedrijfsnaam',place:'Vestigingsplaats',address:'Vestigingsadres',kvk:'KvK-nummer',contact:'Contactgegevens',privacyContact:'Privacycontact'} as const;
const keys=Object.keys(labels) as (keyof OperatorFields)[];
const empty:OperatorFields={legalName:'',place:'',address:'',kvk:'',contact:'',privacyContact:''};
export function ConnectLegalOperatorPreview({port,draft,onUsePreview}:{port:OperatorPort;draft:TemplateDraft;onUsePreview?:(text:string)=>void}){
 const [state,setState]=useState<OperatorWorkspace|null>(null),[fields,setFields]=useState<OperatorFields>(empty);
 const [busy,setBusy]=useState(true),[error,setError]=useState(''),[message,setMessage]=useState(''),[confirmed,setConfirmed]=useState(false),[reload,setReload]=useState(0);
 const [preview,setPreview]=useState<ReturnType<typeof makeLegalDraftPreview>|null>(null);
 const controller=useRef<AbortController|null>(null),running=useRef(false);
 const apply=(w:OperatorWorkspace)=>{setState(w);setFields(w.profile?Object.fromEntries(keys.map(k=>[k,w.profile![k]])) as OperatorFields:empty);setConfirmed(false);setPreview(null);};
 useEffect(()=>{
  const ctrl=new AbortController();controller.current=ctrl;setState(null);setBusy(true);setError('');setMessage('');setConfirmed(false);setPreview(null);
  void port({actie:'lezen'},ctrl.signal).then(raw=>{if(!ctrl.signal.aborted)apply(validateOperatorResult({actie:'lezen'},raw));}).catch(()=>{if(!ctrl.signal.aborted)setError('Bedrijfsgegevens niet beschikbaar.');}).finally(()=>{if(!ctrl.signal.aborted)setBusy(false);});
  return()=>ctrl.abort();
 },[port,reload]);
 useEffect(()=>()=>controller.current?.abort(),[]);
 const dirty=!!state&&keys.some(k=>fields[k]!== (state.profile?.[k]??''));
 const general=draft.key==='platform_nda_nl'||draft.key==='terms_of_use_nl';
 const canSave=!!state&&dirty&&operatorFields.safeParse(fields).success&&confirmed&&!busy;
 async function save(){
  if(!canSave||!state||running.current)return;
  running.current=true;setBusy(true);setError('');setMessage('');setPreview(null);
  const ctrl=new AbortController();controller.current=ctrl;
  try{
   const w=await saveOperatorConcept(port,state.profile?.revision??0,fields,ctrl.signal);
   if(!ctrl.signal.aborted){apply(w);setMessage('Bedrijfsconcept opgeslagen en teruggelezen.');}
  }catch{if(!ctrl.signal.aborted){setState(null);setConfirmed(false);setError('Registratie niet bevestigd. Laad de actuele versie opnieuw; er wordt niet automatisch opnieuw opgeslagen.');}}
  finally{running.current=false;if(!ctrl.signal.aborted)setBusy(false);}
 }
 async function generate(){
  if(!state?.profile||!general||busy||dirty||running.current)return;
  running.current=true;setBusy(true);setError('');setPreview(null);
  const ctrl=new AbortController();controller.current=ctrl;
  try{
   const fresh=validateOperatorResult({actie:'lezen'},await port({actie:'lezen'},ctrl.signal));
   if(ctrl.signal.aborted)return;
   if(JSON.stringify(fresh)!==JSON.stringify(state)){apply(fresh);setError('Bedrijfsgegevens gewijzigd. Controleer de nieuwe versie.');return;}
   setPreview(makeLegalDraftPreview(draft,state.profile,{}));
  }catch{if(!ctrl.signal.aborted)setError('Voorbeeld niet beschikbaar. Controleer de velden en het documentconcept.');}
  finally{running.current=false;if(!ctrl.signal.aborted)setBusy(false);}
 }
 return <section className="rounded-md border p-3 space-y-3" aria-label="Centrale bedrijfsgegevens en conceptvoorbeeld">
  <h3 className="font-medium">Centrale bedrijfsgegevens</h3>
  <p className="text-xs text-muted-foreground">Interne conceptgegevens, geen verificatie van de juridische identiteit of akkoord.</p>
  {state&&<>
   <p className="text-xs">{state.profile?'Bedrijfsrevisie '+state.profile.revision:'Nog geen bedrijfsprofiel'}</p>
   <div className="grid gap-2 sm:grid-cols-2">{keys.map(k=><label key={k} className="block text-sm">{labels[k]}<Input value={fields[k]} disabled={busy} maxLength={k==='kvk'?8:300} onChange={e=>{setFields(f=>({...f,[k]:e.target.value}));setConfirmed(false);setPreview(null);}}/></label>)}</div>
   <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={!dirty||busy} onChange={e=>setConfirmed(e.target.checked)}/>Ik wil deze gegevens uitsluitend als intern bedrijfsconcept opslaan.</label>
   <Button type="button" disabled={!canSave} onClick={()=>void save()}>Bedrijfsconcept opslaan</Button>
   {general?<Button type="button" variant="outline" disabled={!state.profile||dirty||busy} onClick={()=>void generate()}>Samengesteld concept bekijken</Button>:<p className="text-xs text-muted-foreground">Voor dit document is een afzonderlijke object-, partij- of privacycontrole vereist.</p>}
  </>}
  <Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>setReload(n=>n+1)}>Bedrijfsgegevens opnieuw laden</Button>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  {message&&<p role="status" className="text-sm">{message}</p>}
  {preview&&<article aria-label="Samengesteld conceptvoorbeeld" className="border rounded-md p-3 space-y-2"><h4>{preview.title}</h4><p className="text-xs font-medium">Alleen conceptvoorbeeld · documentrevisie {preview.sourceRevision} · bedrijfsrevisie {preview.operatorRevision}</p><p className="whitespace-pre-wrap break-words text-sm">{preview.text}</p>{onUsePreview&&<Button type="button" variant="outline" disabled={busy||dirty} onClick={()=>onUsePreview(preview.text)}>Overnemen als concepttekst</Button>}</article>}
 </section>;
}
