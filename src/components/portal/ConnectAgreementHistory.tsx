import {useEffect,useMemo,useRef,useState} from 'react';
import {relationReceiptDownload,downloadAgreementPdf} from '../../../portal/receiptContract';
import {Button} from '@/components/ui/button';
import {useAuth} from '@/hooks/useAuth';
import {supabase} from '@/integrations/supabase/client';
import {maakAgreementHistoryClient,type HistoryPage,type HistoryProof} from '@/lib/portal/agreementHistory';
/** Read-only digital proof, never updates legacy candidate flags. */
export default function ConnectAgreementHistory({objectId,relatieId=null}:{objectId:string;relatieId?:string|null}){
 const auth=useAuth();const allowed=auth.heeftToegang&&!auth.loading&&Boolean(auth.user);
 const client=useMemo(()=>maakAgreementHistoryClient(async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?.user.id===auth.user?.id?data.session?.access_token??null:null;}),[auth.user?.id]);
 const [pdfBusy,setPdfBusy]=useState(false),[pdfError,setPdfError]=useState(false);
 const pdfRequest=useRef<AbortController|null>(null);
 const [page,setPage]=useState<HistoryPage|null>(null),[proof,setProof]=useState<HistoryProof|null>(null),[error,setError]=useState(false),[busy,setBusy]=useState(false);
 const request=useRef<AbortController|null>(null);
 async function load(cursor:string|null){request.current?.abort();const ctrl=new AbortController();request.current=ctrl;setBusy(true);setError(false);setProof(null);setPdfError(false);pdfRequest.current?.abort();setPage(null);try{const p=await client.history(objectId,relatieId,cursor,ctrl.signal);if(!ctrl.signal.aborted)setPage(p);}catch{if(!ctrl.signal.aborted)setError(true);}finally{if(!ctrl.signal.aborted)setBusy(false);}}
 useEffect(()=>{setPage(null);setProof(null);setError(false);if(allowed)void load(null);return()=>{request.current?.abort();pdfRequest.current?.abort();};},[client,allowed,objectId,relatieId]);
 async function open(id:string){request.current?.abort();const ctrl=new AbortController();request.current=ctrl;setBusy(true);setError(false);setProof(null);setPdfError(false);pdfRequest.current?.abort();try{const p=await client.proof(objectId,relatieId,id,ctrl.signal);if(!ctrl.signal.aborted)setProof(p);}catch{if(!ctrl.signal.aborted)setError(true);}finally{if(!ctrl.signal.aborted)setBusy(false);}}
 async function download(p:HistoryProof){
  if(!auth.isAdmin||!allowed||pdfBusy||p.objectId!==objectId||p.relatieId!==relatieId)return;
  pdfRequest.current?.abort();const ctrl=new AbortController();pdfRequest.current=ctrl;setPdfBusy(true);setPdfError(false);
  try{
   const cmd=relationReceiptDownload.parse({relatieId:p.item.relatieId,bewijs:p.item.bewijs});
   const {data,error}=await supabase.auth.getSession();
   if(error||!data.session||data.session.user.id!==auth.user?.id||ctrl.signal.aborted)throw Error('Geen interne sessie');
   await downloadAgreementPdf(data.session.access_token,'/api/internal/connect/relatieakkoord-pdf',cmd,'akkoordbewijs-'+p.item.bewijs+'.pdf',(path,init)=>fetch(path,{...init,signal:ctrl.signal}));
  }catch{if(!ctrl.signal.aborted)setPdfError(true);}
  finally{if(pdfRequest.current===ctrl)setPdfBusy(false);}
 }
 if(!allowed)return null;
 return <section className="rounded-md border p-3 space-y-3 min-w-0" aria-label="Digitale bevestigingen"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">Digitale bevestigingen · Bito Connect</h3><Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void load(null)}>Vernieuwen</Button></div>
 <p className="text-xs text-muted-foreground">Historie van geregistreerde akkoordbewijzen. Voorwaardenversies en publicatieversies zijn afzonderlijk. Een bevestiging is geen bewijs van actuele toegang of een aankoopverplichting. Handmatige NDA- en feevelden blijven afzonderlijk.</p>
 {busy&&<p role="status" className="text-sm">Bevestigingen controleren…</p>}
 {error&&<p role="alert" className="text-sm">Digitale bevestigingen niet beschikbaar.</p>}
 {!busy&&!error&&page&&!page.items.length&&<p className="text-sm">Geen digitale bevestigingen geregistreerd.</p>}
 {page?.items.map(i=><div key={i.bewijs} className="border-t pt-2 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><strong>{i.kind==='nda'?'NDA':'Feebevestiging'}</strong><span className="text-xs">{i.versieType==='voorwaarden'?(i.actueleVersie?'Gekoppeld aan huidige publicatie':'Niet gekoppeld aan huidige publicatie'):(i.actueleVersie?'Actuele publicatieversie':'Historische versie')} · {i.versieType==='voorwaarden'?'voorwaarden':'publicatie'} v{i.revision}{i.ingetrokken?' · Bewijs ingetrokken':''}</span></div><p>{i.partij??'Partij niet vastgelegd'} · {i.contact??'Contact niet vastgelegd'}</p><p className="text-xs text-muted-foreground">{new Intl.DateTimeFormat('nl-NL',{dateStyle:'short',timeStyle:'short'}).format(new Date(i.datum))}</p><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={()=>void open(i.bewijs)}>Bekijk bewijs</Button></div>)}
 {page?.nextCursor&&<Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>void load(page.nextCursor)}>Oudere bevestigingen</Button>}
 {proof&&<div className="border rounded-md p-3 space-y-2"><h4 className="font-medium text-sm">Vastgelegde voorwaarden · {proof.item.versieType==='voorwaarden'?'voorwaardenversie':'publicatieversie'} {proof.item.revision}</h4><p className="text-xs break-all">Bewijsreferentie: {proof.item.bewijs}</p><div className="whitespace-pre-wrap break-words text-sm max-h-64 overflow-auto">{proof.item.tekst}</div>{auth.isAdmin&&<Button type="button" size="sm" variant="outline" disabled={pdfBusy} onClick={()=>void download(proof)}>{pdfBusy?'PDF laden…':'Akkoordbewijs downloaden (PDF)'}</Button>}{pdfError&&<p role="alert" className="text-sm text-destructive">PDF niet beschikbaar. Probeer opnieuw vanuit dit bewijs.</p>}{!auth.isAdmin&&<p className="text-xs text-muted-foreground">PDF-download uitsluitend voor bevoegde beheerders.</p>}<Button type="button" size="sm" variant="ghost" onClick={()=>{pdfRequest.current?.abort();setPdfError(false);setProof(null);}}>Sluiten</Button></div>}
 </section>;
}
