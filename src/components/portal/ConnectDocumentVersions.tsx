import {useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import type {DocumentHistory,maakDocumentAdminClient,TemplateWorkspace} from '@/lib/portal/agreementTemplateClient';
type Client=ReturnType<typeof maakDocumentAdminClient>;
export default function ConnectDocumentVersions({client,workspace,disabled,allowRelease=true}:{client:Client;workspace:TemplateWorkspace;disabled:boolean;allowRelease?:boolean}){
 const [history,setHistory]=useState<DocumentHistory|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[selected,setSelected]=useState(''),[confirm,setConfirm]=useState(false),[message,setMessage]=useState('');
 const [pdfBusy,setPdfBusy]=useState(false);
 const seq=useRef(0),locked=useRef(false);
 const key=workspace.key;
 useEffect(()=>{seq.current++;setHistory(null);setSelected('');setConfirm(false);setError('');setMessage('');setBusy(false);return()=>{seq.current++;};},[key,workspace.concept?.revision,workspace.laatsteVersie?.id,client]);
 async function load(){
  const n=++seq.current;setBusy(true);setError('');setConfirm(false);
  try{const h=await client.history(key);if(n===seq.current)setHistory(h);}
  catch{if(n===seq.current){setHistory(null);setError('Historie niet beschikbaar.');}}
  finally{if(n===seq.current)setBusy(false);}
 }
 const latest=history?.items.filter(i=>i.versie!==null).sort((a,b)=>b.versie!-a.versie!)[0];
 const snapshot=history?.items.find(i=>i.snapshotId===workspace.laatsteVersie?.id&&i.conceptRevisie===workspace.concept?.revision);
 const canRelease=allowRelease&&!!snapshot&&!snapshot.releaseId&&!!workspace.beoordeeld&&!disabled;
 const item=history?.items.find(i=>i.snapshotId===selected);
 async function exportPdf(id:string){if(pdfBusy)return;setPdfBusy(true);setError('');try{await client.download(key,id);}catch{setError('PDF niet beschikbaar.');}finally{setPdfBusy(false);}}
 async function release(){
  if(!canRelease||!snapshot||!workspace.concept||!confirm||busy||locked.current)return;
  locked.current=true;const n=++seq.current;setBusy(true);setError('');setMessage('');
  try{const result=await client.release({actie:'vrijgeven',key,expectedRevision:workspace.concept.revision,snapshotId:snapshot.snapshotId,expectedReleaseId:latest?.releaseId??null,bevestigd:true});
   if(n===seq.current){setMessage('Officiële versie '+result.versie+' vastgelegd. Niet geactiveerd voor investeerders.');setConfirm(false);await load();}
  }catch{if(n===seq.current){setHistory(null);setConfirm(false);setError('Vrijgave niet bevestigd. Laad de historie opnieuw.');}}
  finally{locked.current=false;if(n===seq.current)setBusy(false);}
 }
 return <section className="border-t pt-3 space-y-3 min-w-0" aria-label={allowRelease?"Documenthistorie en vrijgave":"Documenthistorie"}>
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium text-sm">{allowRelease?"Versiehistorie en vrijgave":"Versiehistorie"}</h3><Button size="sm" variant="outline" disabled={disabled||busy} onClick={()=>void load()}>{busy?'Laden…':'Historie laden'}</Button></div>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{message&&<p role="status" className="text-sm">{message}</p>}
  {history&&<><p className="text-xs text-muted-foreground">{latest?'Laatste officiële versie: '+latest.versie:'Nog niet vrijgegeven. Eerste officiële versie: 1.'} · Maximaal 100 meest recente snapshots.</p>
   {history.items.length===0?<p className="text-sm">Nog geen goedgekeurde snapshots.</p>:<div className="divide-y rounded-md border">{history.items.map(i=><button key={i.snapshotId} type="button" className="block w-full p-3 text-left break-words hover:bg-muted" onClick={()=>setSelected(i.snapshotId)} aria-pressed={selected===i.snapshotId}><strong>{i.versie===null?'Interne snapshot':'Officiële versie '+i.versie}</strong><span className="block text-xs text-muted-foreground">{new Date(i.goedgekeurdOp).toLocaleString('nl-NL')} · {i.reviewer}</span></button>)}</div>}
   {item&&<article className="border rounded-md p-3 space-y-2 min-w-0"><h4 className="font-semibold break-words">{item.titel}</h4><p className="text-xs text-muted-foreground">Beoordelingsreferentie: {item.reviewReference}</p>{item.releaseId&&<Button variant="outline" disabled={pdfBusy||busy||disabled} onClick={()=>void exportPdf(item.releaseId!)}>{pdfBusy?'PDF laden…':'Officieel document downloaden'}</Button>}<div className="whitespace-pre-wrap break-words text-sm">{item.tekst}</div></article>}
   {canRelease&&<div className="border rounded-md p-3 space-y-2"><h4 className="font-medium">Officiële versie {(latest?.versie??0)+1} vastleggen</h4><p className="text-xs text-muted-foreground">Alleen interne documentvrijgave. De tekst wordt niet aan investeerders aangeboden.</p><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirm} disabled={busy} onChange={e=>setConfirm(e.target.checked)}/>Ik bevestig dat deze beoordeelde tekst als officiële documentversie wordt vastgelegd.</label><Button disabled={!confirm||busy} onClick={()=>void release()}>Documentversie vastleggen</Button></div>}
  </>}
 </section>;
}
