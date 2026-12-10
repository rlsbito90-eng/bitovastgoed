import RegistrationProofLinks from '../../../portal/RegistrationProofLinks';
import {downloadRelationRegistrationProof} from '../../../portal/pilotRegistrationProofDownload';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {supabase} from '@/integrations/supabase/client';
import {useAuth} from '@/hooks/useAuth';
import {relationReceiptCommand,relationReceiptPage,relationReceiptDownload,downloadAgreementPdf,receiptTitles,type ReceiptRow} from '../../../portal/receiptContract';
export default function ConnectRelationAgreements({relationId}:{relationId:string}){
 const auth=useAuth();const allowed=auth.isAdmin&&!auth.loading&&!!auth.user;
 const [rows,setRows]=useState<ReceiptRow[]>([]),[cursor,setCursor]=useState<string|null>(null),[selected,setSelected]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(false),[loaded,setLoaded]=useState(false);
 const [pdfBusy,setPdfBusy]=useState(false),[pdfError,setPdfError]=useState(false);
 const req=useRef<AbortController|null>(null),locked=useRef(false);
 const load=useMemo(()=>async(after:string|null,signal:AbortSignal)=>{
  const cmd=relationReceiptCommand.parse({relatieId:relationId,cursor:after});
  const {data,error}=await supabase.auth.getSession();if(error||!data.session||data.session.user.id!==auth.user?.id)throw Error('Geen interne sessie');
  const r=await fetch('/api/internal/connect/relatieakkoorden',{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(cmd),cache:'no-store',credentials:'omit',redirect:'error',signal});
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Historie niet beschikbaar');
  const page=relationReceiptPage.parse(await r.json());if(page.relatieId!==relationId)throw Error('Onjuiste relatie');return page;
 },[auth.user?.id,relationId]);
 useEffect(()=>{req.current?.abort();setRows([]);setCursor(null);setSelected('');setLoaded(false);setError(false);setBusy(false);return()=>req.current?.abort();},[load,allowed]);
 async function read(after:string|null){
  if(!allowed||locked.current)return;locked.current=true;const ctrl=new AbortController();req.current=ctrl;setBusy(true);setError(false);
  try{const p=await load(after,ctrl.signal);if(!ctrl.signal.aborted){setRows(old=>after?[...old,...p.items.filter(i=>!old.some(x=>x.bewijs===i.bewijs))]:p.items);setCursor(p.nextCursor);setLoaded(true);}}
  catch{if(!ctrl.signal.aborted){setRows([]);setSelected('');setCursor(null);setLoaded(false);setError(true);}}
  finally{locked.current=false;if(!ctrl.signal.aborted)setBusy(false);}
 }
 async function exportPdf(proof:string){if(pdfBusy||!allowed)return;setPdfBusy(true);setPdfError(false);try{const cmd=relationReceiptDownload.parse({relatieId:relationId,bewijs:proof});const {data,error}=await supabase.auth.getSession();if(error||!data.session||data.session.user.id!==auth.user?.id)throw Error('Geen interne sessie');await downloadAgreementPdf(data.session.access_token,'/api/internal/connect/relatieakkoord-pdf',cmd,'akkoordbewijs-'+proof+'.pdf');}catch{setPdfError(true);}finally{setPdfBusy(false);}}
 async function exportRegistration(proof:string){if(!allowed)throw Error('Geen interne toegang');const {data,error}=await supabase.auth.getSession();if(error||!data.session||data.session.user.id!==auth.user?.id)throw Error('Geen interne sessie');await downloadRelationRegistrationProof(data.session.access_token,relationId,proof);}
 if(!allowed)return null;
 const proof=rows.find(i=>i.bewijs===selected);
 return <section className="section-card p-4 sm:p-5 space-y-3 min-w-0" aria-label="Bito Connect overeenkomsten">
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Overeenkomsten · Bito Connect</h3><Button size="sm" variant="outline" disabled={busy} onClick={()=>void read(null)}>{busy?'Laden…':loaded?'Vernieuwen':'Historie laden'}</Button></div>
  <p className="text-sm text-muted-foreground">Onafhankelijke NDA- en feeakkoorden van deze relatie. Geen actuele publicatierechten.</p>
  {error&&<p role="alert" className="text-sm text-destructive">Akkoordhistorie niet beschikbaar.</p>}
  {loaded&&!rows.length&&<p className="text-sm">Geen geregistreerde overeenkomsten.</p>}
  {!!rows.length&&<div className="divide-y rounded-md border">{rows.map(e=><button type="button" key={e.bewijs} className="w-full p-3 text-left break-words hover:bg-muted" aria-pressed={selected===e.bewijs} onClick={()=>setSelected(e.bewijs)}><strong>{receiptTitles[e.soort]}</strong><span className="block text-xs text-muted-foreground">{e.contact??'Historische naam onbekend'} · {new Date(e.datum).toLocaleString('nl-NL')} · {e.ingetrokken?'Ingetrokken':'Geregistreerd'}</span></button>)}</div>}
  {proof&&<article className="border rounded-md p-3 space-y-2 min-w-0"><h4 className="font-medium">{receiptTitles[proof.soort]}</h4><p className="text-xs break-all">Bewijsnummer: {proof.bewijs}</p><p className="text-sm">Ontvanger: {proof.partij??'Niet historisch vastgelegd'}<br/>Vertegenwoordiger: {proof.contact??'Niet historisch vastgelegd'}</p><p className="text-sm">Voorwaardenversie {proof.versie}</p>{proof.partij&&proof.contact&&<Button variant="outline" disabled={pdfBusy} onClick={()=>void exportPdf(proof.bewijs)}>{pdfBusy?'PDF laden…':'Akkoordbewijs downloaden'}</Button>}{pdfError&&<p role="alert" className="text-sm text-destructive">PDF niet beschikbaar.</p>}<RegistrationProofLinks key={relationId+":"+proof.bewijs} items={proof.juridischeBewijzen} download={exportRegistration}/><div className="whitespace-pre-wrap break-words text-sm">{proof.tekst}</div></article>}
  {cursor&&<Button variant="outline" disabled={busy} onClick={()=>void read(cursor)}>Meer overeenkomsten</Button>}
 </section>;
}
