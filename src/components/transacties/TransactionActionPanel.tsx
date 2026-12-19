import { useEffect,useId,useRef,useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { postTransactionCommand,TransactionRequestError } from '@/lib/transacties/api';
import type { OperatorAction,TransactionCommand } from '@/lib/transacties/contract';

export type OperatorSelection={action:OperatorAction;subjectId:string;label:string};
const labels:Record<OperatorAction,string>={verify_party:'Identiteit controleren',resolve_issue:'Aandachtspunt afhandelen',confirm_condition:'Voorwaarde als voldaan registreren'};
export default function TransactionActionPanel({transactionId,revision,selection,onClose,onReload}:{transactionId:string;revision:number;selection:OperatorSelection;onClose:()=>void;onReload:()=>void}){
 const {session,heeftToegang,loading}=useAuth();
 const [evidence,setEvidence]=useState('');
 const [status,setStatus]=useState<'editing'|'saving'|'uncertain'|'invalid'|'conflict'|'forbidden'>('editing');
 const pending=useRef<TransactionCommand|null>(null);
 const locked=useRef(false);
 const mounted=useRef(true);
 const evidenceId=useId();
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 async function submit(){
  if(locked.current||!heeftToegang||loading||!session?.access_token||status==='conflict'||status==='forbidden')return;
  if(!pending.current){
   if(!evidence.trim()||evidence.length>1000)return;
   pending.current={revision,request_id:crypto.randomUUID(),action:selection.action,subject_id:selection.subjectId,occurred_at:new Date().toISOString(),evidence:evidence.trim(),data:selection.action==='confirm_condition'?{status:'satisfied'}:{}};
  }
  locked.current=true;setStatus('saving');
  try{
   await postTransactionCommand(transactionId,session.access_token,pending.current);
   if(mounted.current)onReload();
  }catch(err){
   if(!mounted.current)return;
   if(err instanceof TransactionRequestError&&err.status===409)setStatus('conflict');
   else if(err instanceof TransactionRequestError&&[401,403].includes(err.status))setStatus('forbidden');
   else if(err instanceof TransactionRequestError&&err.status===400){pending.current=null;setStatus('invalid');}
   else setStatus('uncertain'); // retain exact request; don't automatically retry or report success
  }finally{locked.current=false;}
 }
 const saving=status==='saving',uncertain=status==='uncertain',reloadOnly=status==='conflict'||status==='forbidden';
 return <form className="section-card p-4 sm:p-5 space-y-3" onSubmit={e=>{e.preventDefault();void submit();}}>
  <h2 className="section-title">{labels[selection.action]}</h2>
  <p className="text-sm font-medium">{selection.label}</p>
  <p className="text-sm text-muted-foreground">Registreer deze controle alleen wanneer je die daadwerkelijk hebt uitgevoerd. Het huidige tijdstip wordt vastgelegd. Vermeld geen identiteitsnummers, bankgegevens of andere gevoelige gegevens.</p>
  <label htmlFor={evidenceId} className="field-label">Toelichting / verwijzing naar onderbouwing</label>
  <textarea id={evidenceId} required maxLength={1000} rows={3} value={evidence} disabled={saving||uncertain||reloadOnly} onChange={e=>setEvidence(e.target.value)} className="w-full rounded-md border border-border bg-background p-3 text-sm" />
  {status==='invalid'&&<p role="alert" className="text-sm text-destructive">De wijziging is niet geaccepteerd. Controleer de invoer en probeer opnieuw.</p>}
  {status==='conflict'&&<p role="alert" className="text-sm text-destructive">Dit dossier is tussentijds gewijzigd of de actie heeft geen geldige vervolgstatus. Laad de actuele stand opnieuw.</p>}
  {status==='forbidden'&&<p role="alert" className="text-sm text-destructive">Je huidige rechten zijn onvoldoende. Laad het dossier opnieuw.</p>}
  {uncertain&&<p role="alert" className="text-sm text-muted-foreground">Er is geen bevestiging van de server ontvangen. Probeer exact hetzelfde verzoek opnieuw of laad eerst de actuele stand.</p>}
  <div className="flex flex-wrap gap-2">
   {!reloadOnly&&<button type="submit" disabled={saving||loading||!heeftToegang||!evidence.trim()} className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm disabled:opacity-50">{saving?'Bezig met opslaan…':uncertain?'Hetzelfde verzoek opnieuw':'Bevestigen'}</button>}
   {(uncertain||reloadOnly)&&<button type="button" onClick={onReload} className="border rounded-md px-3 py-2 text-sm">Actuele stand laden</button>}
   {!saving&&!uncertain&&!reloadOnly&&<button type="button" onClick={onClose} className="border rounded-md px-3 py-2 text-sm">Annuleren</button>}
  </div>
 </form>;
}
