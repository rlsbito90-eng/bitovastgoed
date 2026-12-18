import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCopy, FileText, ListChecks, Loader2, RefreshCw, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react';
import BitoAiAnswer from './BitoAiAnswer';
import PageHeader from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { BitoAiClientError, MAX_INPUT_BYTES, canRequest, formatUsdMicros, inputBytes, messageForError } from '@/lib/bitoAi/client';
import type { BitoAiClient, BitoAiMode, BitoAiResult, BitoAiStatus } from '@/lib/bitoAi/client';

const modes = [
  {value:'concept' as const,label:'Conceptbericht',icon:FileText,description:'E-mail of zakelijke terugkoppeling'},
  {value:'samenvatting' as const,label:'Samenvatting',icon:ListChecks,description:'Feiten en openstaande punten'},
  {value:'analyse' as const,label:'Commerciële analyse',icon:TrendingUp,description:'Kansen, risico’s en aannames'},
];

function statusLabel(status:BitoAiStatus|null,loading:boolean) {
  if(loading)return 'Status controleren…';
  if(!status)return 'Niet beschikbaar';
  if(status.paused)return 'Gepauzeerd';
  if(!status.enabled||!status.paidGateOpen)return 'Niet vrijgegeven';
  if(!canRequest(status))return 'Budgetgrens bereikt';
  return 'Handmatige opdrachten toegestaan';
}
function BudgetBar({label,used,limit}:{label:string;used:number;limit:number}) {
  const ratio=limit>0?Math.min(100,Math.max(0,used/limit*100)):0;
  return <div className="space-y-2">
    <div className="flex flex-wrap items-baseline justify-between gap-1">
      <span className="text-sm font-medium">{label}</span>
      <span className="text-sm tabular-nums text-foreground">{formatUsdMicros(used)} / {formatUsdMicros(limit)}</span>
    </div>
    <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={label}
      aria-valuenow={Math.round(ratio)} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full ${ratio>=80?'bg-warning':'bg-accent'}`} style={{width:`${ratio}%`}} />
    </div>
  </div>;
}

export default function BitoAiWorkspace({chat=false,accessToken,client,fixedAnalysis,analysisTitle,analysisDescription,analysisNotice}:{chat?:boolean;accessToken:string;client:BitoAiClient;fixedAnalysis?:string;analysisTitle?:string;analysisDescription?:string;analysisNotice?:string}) {
  const [history,setHistory]=useState<{q:string;a:string}[]>([]);
  const inputRef=useRef<HTMLTextAreaElement>(null);
  const latestAnswer=useRef<HTMLDivElement>(null);

  const token=useRef(accessToken);
  const mounted=useRef(false);
  const statusSequence=useRef(0);
  const statusController=useRef<AbortController|null>(null);
  const inFlight=useRef(false);
  const [status,setStatus]=useState<BitoAiStatus|null>(null);
  const [statusLoading,setStatusLoading]=useState(true);
  const [statusError,setStatusError]=useState<string|null>(null);
  const [mode,setMode]=useState<BitoAiMode>(fixedAnalysis===undefined?'concept':'analyse');
  const [draft,setText]=useState('');
  const text=fixedAnalysis??draft;
  const [running,setRunning]=useState(false);
  const [result,setResult]=useState<BitoAiResult|null>(null);
  const [runError,setRunError]=useState<string|null>(null);
  const [uncertain,setUncertain]=useState(false);
  const [copyStatus,setCopyStatus]=useState<string|null>(null);
  const bytes=inputBytes(text);
  useEffect(()=>{token.current=accessToken;},[accessToken]);

  const refreshStatus=useCallback(async()=>{
    const sequence=++statusSequence.current;
    statusController.current?.abort();
    const controller=new AbortController();
    statusController.current=controller;
    setStatusLoading(true);setStatus(null);setStatusError(null);
    try {
      const current=await client.status(token.current,controller.signal);
      if(mounted.current&&sequence===statusSequence.current)setStatus(current);
    } catch(error) {
      if(mounted.current&&sequence===statusSequence.current&&!controller.signal.aborted)setStatusError(messageForError(error));
    } finally {
      if(mounted.current&&sequence===statusSequence.current)setStatusLoading(false);
    }
  },[client]);
  useEffect(()=>{
    mounted.current=true;
    void refreshStatus();
    return ()=>{mounted.current=false;statusSequence.current++;statusController.current?.abort();};
  },[refreshStatus]);

  // Scroll to the start of the new response once; do not jump on status refresh
  // or automatically open the mobile keyboard.
  useEffect(()=>{if(chat&&history.length)latestAnswer.current?.scrollIntoView?.({block:'start',behavior:'instant'});},[chat,history.length]);
  const outgoing=chat?'BITO_CHAT_V3 '+JSON.stringify({question:text.trim(),previous:history.slice(-4).map(h=>h.q.slice(0,400))}):text.trim();
  const runnable=inputBytes(outgoing)<=MAX_INPUT_BYTES&&!running&&!statusLoading&&!uncertain&&canRequest(status)&&!!text.trim()&&bytes<=MAX_INPUT_BYTES;
  async function submit(event:React.FormEvent) {
    event.preventDefault();
    // Synchronous ref blocks double clicks before React commits the disabled state.
    if(inFlight.current||!runnable)return;
    inFlight.current=true;setRunning(true);setRunError(null);setCopyStatus(null);setResult(null);
    try {
      const command={requestId:crypto.randomUUID(),mode:chat?('analyse' as const):fixedAnalysis===undefined?mode:('analyse' as const),text:outgoing};
      const answer=await client.run(token.current,command);
      if(mounted.current){setResult(answer);if(chat){setHistory(h=>[...h,{q:text.trim(),a:answer.text}]);setText('');}}
    } catch(error) {
      if(mounted.current){
        setRunError(messageForError(error));
        setUncertain(!(error instanceof BitoAiClientError)||error.outcomeUnknown);
      }
    } finally {
      inFlight.current=false;
      if(mounted.current){
        setRunning(false);
        // Readback only. Never automatically repeat a paid command.
        void refreshStatus();
      }
    }
  }
  async function copy(value=result?.text) {
    if(!value)return;
    try {
      await navigator.clipboard.writeText(value);
      if(mounted.current)setCopyStatus(chat?'Antwoord gekopieerd.':'Concept gekopieerd.');
    } catch {
      if(mounted.current)setCopyStatus('Kopiëren is niet gelukt. Selecteer de tekst handmatig.');
    }
  }
  const label=statusLabel(status,statusLoading);
  const ready=canRequest(status);
  return (
    <div className="mx-auto w-full max-w-6xl min-w-0 space-y-5 pb-10">
      <PageHeader title={fixedAnalysis===undefined?"Bito AI":(analysisTitle??"AI-matchanalyse")} subtitle={fixedAnalysis===undefined?(chat?"Stel een vraag over je CRM of vraag om een commercieel advies.":"Concepten, samenvattingen en commerciële analyses."):(analysisDescription??"Controleer de gecodeerde matchgegevens vóór uitvoering.")}
        actions={<span role="status" className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${ready?'border-accent/30 text-foreground':'border-border bg-muted/50 text-muted-foreground'}`}>
          {statusLoading?<Loader2 className="h-3.5 w-3.5 animate-spin"/>:ready?<CheckCircle2 className="h-3.5 w-3.5 text-accent"/>:<ShieldCheck className="h-3.5 w-3.5"/>}{label}
        </span>}/>
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <Card className="min-w-0 space-y-5 p-4 sm:p-6">
            {chat&&(history.length>0||running)&&<div className="min-w-0 space-y-6" role="log" aria-label="Gesprek met Bito AI">
                {history.map((h,i)=><div key={i} className="min-w-0 space-y-4 border-b border-border/70 pb-5">
                  <div className="ml-auto w-fit max-w-[92%] rounded-2xl rounded-br-sm bg-muted px-4 py-2.5 text-sm leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]">{h.q}</div>
                  <div ref={i===history.length-1?latestAnswer:undefined} className="min-w-0 scroll-mt-24">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4 text-accent" aria-hidden/>Bito AI</span>
                      <Button type="button" variant="ghost" size="icon" aria-label={'Antwoord '+(i+1)+' kopiëren'} onClick={()=>void copy(h.a)}><ClipboardCopy className="h-4 w-4"/></Button>
                    </div>
                    <BitoAiAnswer text={h.a}/>
                  </div>
                </div>)}
                {running&&<div className="space-y-3">
                  <div className="ml-auto w-fit max-w-[92%] rounded-2xl rounded-br-sm bg-muted px-4 py-2.5 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{text.trim()}</div>
                  <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin"/>Bito AI zoekt en verwerkt je vraag…</p>
                </div>}
                {chat&&copyStatus&&<p role="status" className="text-xs text-muted-foreground">{copyStatus}</p>}
              </div>}
<form onSubmit={submit} className="space-y-5">
              {!chat&&fixedAnalysis===undefined&&<fieldset disabled={running} className="space-y-2">
                <legend className="mb-2 text-sm font-semibold">Wat wil je doen?</legend>
                <div className="grid gap-2 sm:grid-cols-3">
                  {modes.map(({value,label:modeLabel,icon:Icon,description})=><label key={value}
                    className={`flex cursor-pointer flex-col gap-2 rounded-lg border p-3 text-sm transition-colors focus-within:ring-2 focus-within:ring-ring ${mode===value?'border-accent bg-accent/10':'border-border hover:bg-muted/40'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <Icon className={`h-5 w-5 shrink-0 ${mode===value?'text-accent':'text-muted-foreground'}`} aria-hidden/>
                      <input type="radio" name="bito-ai-mode" value={value} checked={mode===value}
                        onChange={()=>setMode(value)} className="h-4 w-4 accent-accent" aria-label={modeLabel}/>
                    </div>
                    <span className="font-medium leading-tight">{modeLabel}</span>
                    <span className="text-xs leading-relaxed text-muted-foreground">{description}</span>
                  </label>)}
                </div>
              </fieldset>}
              <div className="space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <label htmlFor="bito-ai-text" className="text-sm font-semibold">{fixedAnalysis===undefined?(chat?"Vraag aan Bito AI":"Jouw opdracht"):"Gegevens voor AI (alleen lezen)"}</label>
                  <span className={`text-xs tabular-nums ${bytes>MAX_INPUT_BYTES?'text-destructive':'text-muted-foreground'}`}>{bytes.toLocaleString('nl-NL')} / {MAX_INPUT_BYTES.toLocaleString('nl-NL')} bytes</span>
                </div>
                <Textarea ref={inputRef} onKeyDown={event=>{
 if(!chat||event.key!=='Enter'||event.shiftKey||event.nativeEvent.isComposing||fixedAnalysis!==undefined)return;
 event.preventDefault();
 if(!event.repeat&&runnable) event.currentTarget.form?.requestSubmit();
}} id="bito-ai-text" value={text} onChange={event=>setText(event.target.value)} disabled={running} readOnly={fixedAnalysis!==undefined}
                  className={chat?"min-h-[76px] max-h-48 resize-y text-base leading-relaxed":"min-h-44 resize-y leading-relaxed"} rows={chat?2:undefined} placeholder={chat?"Welke objecten hebben hoge prioriteit?":"Typ hier je opdracht en de noodzakelijke informatie…"} aria-describedby="bito-ai-privacy"/>
                <p id="bito-ai-privacy" className="text-xs leading-relaxed text-muted-foreground">
                  {fixedAnalysis===undefined?(chat?"Enter verstuurt · Shift+Enter voor een nieuwe regel. Je vraag, maximaal vier vorige vragen en geselecteerde CRM-gegevens kunnen naar OpenAI voor het antwoord. Gesprek blijft in dit scherm.":"Gebruik alleen gegevens die nodig zijn. Deel geen wachtwoorden, geheime sleutels of onnodige persoonsgegevens."):(analysisNotice??"Alleen de getoonde codes, categorieën en bewijsstatussen worden verzonden; namen en dossiergegevens blijven in CRM.")}
                </p>
              </div>
              {runError&&<div role="alert" className="rounded-lg border border-warning/40 bg-warning/5 p-3 text-sm">
                <p className="font-medium">{runError}</p>
                {uncertain&&<p className="mt-1 text-muted-foreground">De vorige opdracht kan al kosten hebben veroorzaakt. We voeren deze niet automatisch opnieuw uit.</p>}
              </div>}
              {uncertain&&<div className="space-y-2 rounded-lg border border-border p-3">
                <p className="text-sm">Controleer de kostenstatus voordat je een nieuwe opdracht start.</p>
                <Button type="button" variant="outline" size="sm" disabled={statusLoading||!ready||status?.openCount!==0||status?.heldMicros!==0}
                  onClick={()=>{setUncertain(false);setRunError(null);setText('');}}>Kostenstatus gecontroleerd — nieuwe opdracht</Button>
              </div>}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                {fixedAnalysis===undefined&&<Button type="button" variant="ghost" disabled={running||(!text&&!result&&!history.length)} onClick={()=>{setHistory([]);setText('');setResult(null);setCopyStatus(null);}}>
                  {chat?"Nieuw gesprek":"Invoer wissen"}
                </Button>}
                <Button type="submit" className="w-full sm:w-auto" disabled={!runnable}>
                  {running?<Loader2 className="animate-spin" />:<Sparkles/>}{running?'Opdracht wordt verwerkt…':chat?'Versturen':'Opdracht uitvoeren'}
                </Button>
              </div>
              {!ready&&!running&&<p className="text-xs text-muted-foreground">Uitvoeren kan pas nadat de server en het budget zijn vrijgegeven.</p>}
            </form>
          </Card>

          {(!chat||result)&&<Card className={chat?"min-w-0 p-3 sm:p-4":"min-w-0 p-4 sm:p-6"}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold"><FileText className="h-4 w-4 text-muted-foreground"/> Resultaat</h2>
              {result&&<Button type="button" variant="outline" size="sm" onClick={()=>void copy()}><ClipboardCopy/> Kopiëren</Button>}
            </div>
            {running?<p role="status" className="text-sm text-muted-foreground">Bito AI werkt aan je opdracht.</p>:result?
              <div className="space-y-3">
                <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 p-3 text-xs">
                  <span className="font-medium">{chat?"Alleen lezen · laatste antwoord":"Ter beoordeling — niet verzonden of opgeslagen in een dossier"}</span>
                  <span className="tabular-nums">Verbruik: {formatUsdMicros(result.chargeMicros)}</span>
                </div>
                {!chat&&<BitoAiAnswer text={result.text}/>} 
                {!chat&&copyStatus&&<p role="status" className="text-xs text-muted-foreground">{copyStatus}</p>}
              </div>:<p className="text-sm text-muted-foreground">Hier verschijnt het resultaat van een uitgevoerde opdracht.</p>}
          </Card>}
        </div>

        <Card className="min-w-0 space-y-4 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Kostenbeheer</h2>
            <Button type="button" variant="ghost" size="icon" aria-label="Kostenstatus vernieuwen" disabled={statusLoading||running} onClick={()=>void refreshStatus()}>
              <RefreshCw className={statusLoading?'animate-spin':''}/>
            </Button>
          </div>
          {statusLoading?<p role="status" className="text-sm text-muted-foreground">Budgetstatus ophalen…</p>:status?
            <>
              <BudgetBar label="Maandbudget" used={status.monthUsedMicros} limit={status.monthLimitMicros}/>
              <BudgetBar label="Dagbudget" used={status.dayUsedMicros} limit={status.dayLimitMicros}/>
              <dl className="space-y-2 border-t border-border pt-3 text-sm">
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Gereserveerd</dt><dd className="tabular-nums font-medium">{formatUsdMicros(status.heldMicros)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Opdrachten vandaag</dt><dd className="tabular-nums font-medium">{status.dayRequests} / {status.dayRequestLimit}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Open boekingen</dt><dd className="tabular-nums font-medium">{status.openCount}</dd></div>
              </dl>
              {status.warning!=='ok'&&<div className="flex items-start gap-2 rounded-md bg-muted/50 p-3 text-xs text-muted-foreground"><AlertTriangle className="h-4 w-4 shrink-0"/>
                {status.warning==='50_percent'?'50% van het maandbudget gebruikt of gereserveerd.':status.warning==='80_percent'?'80% van het maandbudget gebruikt of gereserveerd.':status.warning==='paused'?'Kostencontrole vereist; nieuwe opdrachten zijn geblokkeerd.':status.warning==='limit'?'Maandbudget bereikt.':'De databasevrijgave staat uit.'}</div>}
              <p className="text-xs leading-relaxed text-muted-foreground">Bedragen in USD, inclusief reserveringen en conservatieve kostenbewaking. De server handhaaft de limieten vóór iedere betaalde opdracht.</p>
            </>:<div role="status" className="space-y-2 rounded-lg border border-border bg-muted/40 p-3">
              <p className="text-sm font-medium">Budgetstatus niet beschikbaar</p>
              <p className="text-xs leading-relaxed text-muted-foreground">{statusError??'Er is geen bevestigde serverstatus.'}</p>
            </div>}
        </Card>
      </div>
    </div>
  );
}

