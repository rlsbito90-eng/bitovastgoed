import {useEffect,useMemo,useRef,useState} from 'react';
import {PRIVACY_NOTICE_CANDIDATE} from '@/lib/portal/privacyNoticeCandidate';
import {LEGAL_DRAFT_BUNDLE_MAX_BYTES,parseLegalDraftBundle,importedDraftFor,unresolvedDraftFields,importMissingLegalDrafts,type LegalDraftBundle,type LegalImportReport} from '@/lib/portal/legalDraftBundle';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {supabase} from '@/integrations/supabase/client';
import {useAuth} from '@/hooks/useAuth';
import {maakTemplateClient,maakDocumentAdminClient,maakPlatformActivationClient,templateCatalog,type TemplateClient,type TemplateCommand,type TemplateWorkspace} from '@/lib/portal/agreementTemplateClient';
import ConnectPlatformActivation from './ConnectPlatformActivation';
import ConnectDocumentVersions from './ConnectDocumentVersions';
import {ConnectLegalOperatorPreview} from './ConnectTemplateAdminOperatorPreview';
import type {OperatorPort} from '@/lib/portal/legalDraftBundleOperatorProfile';
import {maakOperatorProfileProductionCandidateClient} from '@/lib/portal/legalDraftBundleOperatorReviewClient';
// Paired internal release candidate; deployment flag remains required.
export const OPERATOR_PROFILE_UI_APPROVED=true;
// Paired with the closed server gate; no production UI activation yet.
export const PILOT_DOCUMENT_UI_APPROVED=true; // paired with exact deployment configuration
const pilotKeys=['platform_nda_nl','terms_of_use_nl','seller_mandate_nl','buyer_fee_nl'];
export function TemplateEditor({client,documents,activation,conceptOnly=false,operatorPort,pilotReview=false,initialKey=null}:{initialKey?:string|null;client:TemplateClient;operatorPort?:OperatorPort;documents?:ReturnType<typeof maakDocumentAdminClient>;activation?:ReturnType<typeof maakPlatformActivationClient>;conceptOnly?:boolean;pilotReview?:boolean}){
 const [key,setKey]=useState(templateCatalog.find(c=>c.key===initialKey)?.key??templateCatalog[0].key);
 const entry=templateCatalog.find(e=>e.key===key)!;
 const [workspace,setWorkspace]=useState<TemplateWorkspace|null>(null);
 const [title,setTitle]=useState(''),[text,setText]=useState('');
 const [reviewer,setReviewer]=useState(''),[reviewReference,setReviewReference]=useState('');
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const [preview,setPreview]=useState(false),[confirm,setConfirm]=useState(false),[reload,setReload]=useState(0);
 const request=useRef<AbortController|null>(null),running=useRef(false);
 const [bundle,setBundle]=useState<LegalDraftBundle|null>(null),[importError,setImportError]=useState(''),[importBusy,setImportBusy]=useState(false);
 const importSequence=useRef(0);
 const [batchConfirm,setBatchConfirm]=useState(false),[batchReport,setBatchReport]=useState<LegalImportReport>({saved:[],skipped:[]}),[batchStatus,setBatchStatus]=useState('');
 const imported=importedDraftFor(bundle,key),openFields=unresolvedDraftFields(text);
 const staticPilot=key==='platform_nda_nl'||key==='terms_of_use_nl';
 const privacyReady=key==='privacy_notice_nl'&&text===PRIVACY_NOTICE_CANDIDATE&&openFields.length===0;
 const pilotEligible=pilotReview&&(privacyReady||(pilotKeys.includes(key)&&(!staticPilot||openFields.length===0)));
 const documentConceptOnly=conceptOnly&&!pilotEligible;
 useEffect(()=>()=>{importSequence.current++;},[]);
 async function loadBundle(file:File|undefined){
  if(!file)return;
  const sequence=++importSequence.current;setImportBusy(true);setBundle(null);setImportError('');setBatchConfirm(false);setBatchStatus('');setBatchReport({saved:[],skipped:[]});
  try{if(file.size>LEGAL_DRAFT_BUNDLE_MAX_BYTES)throw Error('size');const b=parseLegalDraftBundle(await file.text());if(sequence===importSequence.current)setBundle(b);}
  catch{if(sequence===importSequence.current)setImportError('Ongeldig conceptbestand. Gebruik het gecontroleerde JSON-conceptpakket.');}
  finally{if(sequence===importSequence.current)setImportBusy(false);}
 }
 const current=workspace?.key===key?workspace:null;
 const dirty=!!current&&(title!==(current.concept?.title??entry.title)||text!==(current.concept?.text??''));
 const approved=!!current?.concept&&current.laatsteVersie?.conceptRevisie===current.concept.revision;
 function apply(w:TemplateWorkspace){setWorkspace(w);setTitle(w.concept?.title??entry.title);setText(w.concept?.text??'');setReviewer('');setReviewReference('');setConfirm(false);}
 useEffect(()=>{
  const ctrl=new AbortController();request.current=ctrl;setWorkspace(null);setBusy(true);setMessage('');setError('');setPreview(false);setConfirm(false);
  void client.request({actie:'lezen',key},ctrl.signal).then(w=>{if(!ctrl.signal.aborted)apply(w);}).catch(()=>{if(!ctrl.signal.aborted)setError('Templatebeheer is niet beschikbaar.');}).finally(()=>{if(!ctrl.signal.aborted)setBusy(false);});
  return()=>ctrl.abort();
 },[client,key,reload]);
 async function execute(cmd:TemplateCommand){
  if(!current||busy||running.current)return;
  running.current=true;setBusy(true);setError('');setMessage('');
  const ctrl=new AbortController();request.current=ctrl;
  try{const w=await client.request(cmd,ctrl.signal);if(!ctrl.signal.aborted){apply(w);setMessage(cmd.actie==='goedkeuren'?'Snapshot goedgekeurd. Niet vrijgegeven.':cmd.actie==='beoordeling_registreren'?'Beoordeling geregistreerd.':'Concept opgeslagen.');}}
  catch(e){if(!ctrl.signal.aborted)setError(e instanceof Error?e.message:'Opdracht niet bevestigd.');}
  finally{running.current=false;if(!ctrl.signal.aborted)setBusy(false);}
 }
 async function importBatch(){
  if(!bundle||!current||busy||dirty||importBusy||!batchConfirm||running.current)return;
  running.current=true;setBusy(true);setBatchConfirm(false);setBatchStatus('Concepten controleren en opslaan…');setBatchReport({saved:[],skipped:[]});
  const ctrl=new AbortController();request.current=ctrl;
  try{
   const result=await importMissingLegalDrafts(client,bundle,ctrl.signal,r=>{if(!ctrl.signal.aborted)setBatchReport(r);});
   if(!ctrl.signal.aborted){setBatchReport(result);setBatchStatus('Conceptimport afgerond. Geen beoordeling, goedkeuring of vrijgave uitgevoerd.');}
  }catch{if(!ctrl.signal.aborted)setBatchStatus('Import gestopt. Controleer de opgeslagen concepten; een onzekere registratie wordt niet automatisch herhaald.');}
  finally{running.current=false;if(!ctrl.signal.aborted){setBusy(false);setReload(r=>r+1);}}
 }
 useEffect(()=>()=>request.current?.abort(),[]);
 return <section className="min-w-0 space-y-4 pt-3" aria-label="Overeenkomsten en voorwaarden">
  <p className="text-sm text-muted-foreground">Interne concepten en goedgekeurde snapshots. De eerste officiële vrijgave krijgt versie 1; geen document wordt hier geactiveerd.</p>
  <label className="block text-sm font-medium">Document<select className="block w-full min-w-0 rounded-md border bg-background p-2 mt-1" value={key} disabled={busy||dirty} onChange={e=>setKey(e.target.value)}>{templateCatalog.map(c=><option key={c.key} value={c.key}>{c.kind==='object_nda_clause'?'Aanvullende NDA · ':''}{c.title}</option>)}</select></label>
  <section className="rounded-md border p-3 space-y-2" aria-label="Conceptbestand importeren">
   <h3 className="text-sm font-medium">Bestaande conceptteksten importeren</h3>
   <p className="text-xs text-muted-foreground">Selecteer het JSON-conceptpakket. Het bestand blijft lokaal in deze sessie totdat je expliciet een concept opslaat. Je kunt ontbrekende concepten in één keer opslaan. Bestaande documenten worden niet overschreven; beoordeling en vrijgave blijven afzonderlijke stappen.</p>
   <label className="block text-sm">Conceptbestand<input type="file" accept=".json,application/json" className="block w-full text-sm mt-1" disabled={busy||dirty||importBusy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';void loadBundle(file);}}/></label>
   {importBusy&&<p role="status" className="text-sm">Conceptbestand controleren…</p>}
   {importError&&<p role="alert" className="text-sm text-destructive">{importError}</p>}
   {bundle&&<><p className="text-sm">{bundle.documents.length} conceptteksten beschikbaar in dit bestand.</p>
    {current?.concept?<p className="text-xs text-muted-foreground">Dit document heeft al een concept. Import overschrijft bestaande teksten niet.</p>:!imported?<p className="text-xs text-muted-foreground">Dit document staat niet in het gekozen bestand.</p>:null}
    <Button type="button" size="sm" variant="outline" disabled={!current||!!current.concept||!imported||busy||dirty||importBusy} onClick={()=>{if(!current||current.concept||!imported||busy||dirty)return;setTitle(imported.title);setText(imported.text);setConfirm(false);setMessage('Concepttekst overgenomen. Nog niet opgeslagen of beoordeeld.');}}>Concept overnemen</Button>
    <div className="space-y-2 border-t pt-2">
     <p className="text-xs text-muted-foreground">De batch controleert alle gekozen documenten eerst. Alleen ontbrekende concepten worden opgeslagen en afzonderlijk teruggelezen. Bij een afwijking stopt de import.</p>
     <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={batchConfirm} disabled={busy||dirty||importBusy||!current} onChange={e=>setBatchConfirm(e.target.checked)}/>Ik wil uitsluitend ontbrekende documenten als concept opslaan.</label>
     <Button type="button" size="sm" disabled={busy||dirty||importBusy||!current||!batchConfirm} onClick={()=>void importBatch()}>Ontbrekende concepten opslaan</Button>
    </div>
    <Button type="button" size="sm" variant="ghost" disabled={busy||importBusy} onClick={()=>{importSequence.current++;setBundle(null);setImportError('');setBatchConfirm(false);}}>Bestand sluiten</Button>
   </>}
   {batchStatus&&<div role="status" className="space-y-1 text-xs"><p>{batchStatus}</p><p>{batchReport.saved.length} teruggelezen · {batchReport.skipped.length} bestaande concepten behouden.</p></div>}
  </section>
  {busy&&!current&&<p role="status">Document laden…</p>}
  {error&&<p role="alert" className="text-sm text-destructive break-words">{error}</p>}
  {message&&<p role="status" className="text-sm">{message}</p>}
  {current&&<>
   <div className="rounded-md border p-3 text-sm space-y-1"><p className="font-medium">{approved?'Goedgekeurde snapshot':current.beoordeeld?'Beoordeling geregistreerd':current.concept?'Concept':'Nog geen concept'}</p><p className="text-muted-foreground">{documentConceptOnly?'Conceptbeheer · juridische beoordeling en vrijgave blijven gesloten.':'Officiële eerste versie: 1 · Goedkeuring activeert geen voorwaarden.'}</p>{current.laatsteVersie&&<p className="text-xs text-muted-foreground">Laatste goedgekeurde snapshot: {new Date(current.laatsteVersie.goedgekeurdOp).toLocaleDateString('nl-NL')}</p>}</div>
   <label className="block text-sm font-medium">Titel<Input value={title} maxLength={200} disabled={busy} onChange={e=>{setTitle(e.target.value);setConfirm(false);}}/></label>
   <label className="block text-sm font-medium">Volledige overeenkomst<textarea className="block w-full min-w-0 rounded-md border bg-background p-3 text-sm mt-1" rows={12} maxLength={12000} value={text} disabled={busy} onChange={e=>{setText(e.target.value);setConfirm(false);}}/></label>
   {openFields.length>0&&<div role="status" className="rounded-md border p-3 text-xs space-y-1"><strong>Open invulvelden ({openFields.length})</strong><p>Vul gegevens in of beoordeel de toepasselijke objectparameters vóór officiële vrijgave. Dit is geen juridische beoordeling.</p><p className="break-words">{openFields.join(' · ')}</p></div>}
   <div className="flex flex-wrap gap-2">
    <Button disabled={busy||!title.trim()||(!dirty&&!!current.concept)} onClick={()=>void execute({actie:'opslaan',key,expectedRevision:current.concept?.revision??0,kind:entry.kind,language:entry.language,title:title.trim(),text})}>Concept opslaan</Button>
    <Button variant="outline" disabled={busy} onClick={()=>setPreview(v=>!v)}>{preview?'Voorbeeld sluiten':'Voorbeeld bekijken'}</Button>
    {pilotReview&&key==='privacy_notice_nl'&&!approved&&text!==PRIVACY_NOTICE_CANDIDATE&&<Button variant="outline" disabled={busy||dirty} onClick={()=>{setText(PRIVACY_NOTICE_CANDIDATE);setConfirm(false);setMessage('Voorbereide privacytekst overgenomen. Controleer en sla op als concept. Er is niets beoordeeld of vrijgegeven.');}}>Voorbereide privacytekst overnemen</Button>}
    {dirty&&<Button variant="outline" disabled={busy} onClick={()=>apply(current)}>Wijzigingen verwerpen</Button>}
   </div>
   {preview&&<article className="rounded-md border p-4 space-y-3 min-w-0" aria-label="Documentvoorbeeld"><h3 className="font-semibold break-words">{title}</h3><p className="text-xs text-muted-foreground">Concept voor versie 1 of een volgende officiële vrijgave</p><div className="whitespace-pre-wrap break-words text-sm">{text||'Geen tekst ingevoerd.'}</div></article>}
   {!documentConceptOnly&&current.concept&&!dirty&&text.trim()&&!approved&&<div className="border-t pt-3 space-y-2">
    {!current.beoordeeld?<><h3 className="font-medium text-sm">Beoordeling registreren</h3><p className="text-xs text-muted-foreground">Registreer uitsluitend een daadwerkelijk uitgevoerde beoordeling van deze tekst. Dit is geen automatische juridische toetsing.</p><label className="block text-sm">Beoordelaar<Input value={reviewer} maxLength={200} disabled={busy} onChange={e=>setReviewer(e.target.value)}/></label><label className="block text-sm">Referentie beoordeling<Input value={reviewReference} maxLength={500} disabled={busy} onChange={e=>setReviewReference(e.target.value)}/></label><Button variant="outline" disabled={busy||!reviewer.trim()||!reviewReference.trim()} onClick={()=>void execute({actie:'beoordeling_registreren',key,expectedRevision:current.concept!.revision,reviewer,reviewReference})}>Beoordeling registreren</Button></>:<><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirm} disabled={busy} onChange={e=>setConfirm(e.target.checked)}/>Ik keur deze beoordeelde tekst goed als interne snapshot, zonder vrijgave.</label><Button variant="outline" disabled={busy||!confirm} onClick={()=>void execute({actie:'goedkeuren',key,expectedRevision:current.concept!.revision})}>Snapshot goedkeuren</Button></>}
   </div>}
  {conceptOnly&&operatorPort&&current.concept&&!dirty&&(!pilotReview||openFields.length>0)&&<ConnectLegalOperatorPreview key={current.concept.key+':'+current.concept.revision} port={operatorPort} draft={current.concept} onUsePreview={pilotReview&&staticPilot?prepared=>{setText(prepared);setConfirm(false);setMessage('Samengestelde tekst overgenomen. Controleer en sla op als concept; er is nog niets goedgekeurd.');}:undefined}/>}
  {documents&&<ConnectDocumentVersions client={documents} workspace={current} disabled={busy||dirty} allowRelease={!documentConceptOnly}/>}
  {!conceptOnly&&activation&&key==='platform_nda_nl'&&<ConnectPlatformActivation client={activation} disabled={busy||dirty}/>}
  </>}
  <Button variant="outline" size="sm" disabled={busy||dirty} onClick={()=>setReload(n=>n+1)}>Opnieuw laden</Button>
 </section>;
}
export default function ConnectTemplateAdmin({initialKey=null}:{initialKey?:string|null}={}){
 const auth=useAuth();
 const clients=useMemo(()=>{const token=async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?.user.id===auth.user?.id?data.session?.access_token??null:null;};return {client:maakTemplateClient(token),documents:maakDocumentAdminClient(token),activation:maakPlatformActivationClient(token)};},[auth.user?.id]);
 const operatorPort=useMemo(()=>{
  const origin=typeof window==='undefined'?'':window.location.origin;
  const token=auth.session?.access_token,subject=auth.user?.id;
  if(!OPERATOR_PROFILE_UI_APPROVED||import.meta.env.VITE_CONNECT_OPERATOR_PROFILE_ENABLED!=='true'||origin!=='https://bitovastgoed.vercel.app'||!auth.isAdmin||auth.loading||!subject||!token||auth.session?.user.id!==subject)return undefined;
  return maakOperatorProfileProductionCandidateClient(origin,async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?.user.id===subject&&data.session.access_token===token?token:null;});
 },[auth.isAdmin,auth.loading,auth.user?.id,auth.session?.access_token,auth.session?.user.id]);
 if(!auth.isAdmin||auth.loading||!auth.user)return null;
 return <TemplateEditor conceptOnly pilotReview={PILOT_DOCUMENT_UI_APPROVED&&import.meta.env.VITE_CONNECT_PILOT_DOCUMENT_REVIEW_ENABLED==='true'&&typeof window!=='undefined'&&window.location.origin==='https://bitovastgoed.vercel.app'} key={auth.user.id+':'+(initialKey??'')} initialKey={initialKey} client={clients.client} operatorPort={operatorPort} documents={clients.documents} activation={import.meta.env.VITE_CONNECT_VERSIONED_TERMS_ENABLED==='true'?clients.activation:undefined}/>;
}
