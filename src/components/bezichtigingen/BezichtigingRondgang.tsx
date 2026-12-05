import BezichtigingBijlagen from './BezichtigingBijlagen';
import BezichtigingAanwezigen from './BezichtigingAanwezigen';
import {ArrowLeft, CalendarDays, ClipboardCheck, MessageSquare, TrendingUp, CalendarCheck, CheckCircle2, MoreHorizontal, Save, Play} from 'lucide-react';
import {useRef,useState} from 'react';
import BezichtigingVerslag from './BezichtigingVerslag';
import {Link} from 'react-router-dom';
import {Button} from '@/components/ui/button';
import {INTERESSE,voorbereidingVoortgang,magOvergaan,type Status,type Interesse,type ChecklistAntwoord} from '@/lib/bezichtigingen/model';
import {STATUS_LABELS,TYPE_LABELS,toonBezoektijd,type Bezoek,type KandidaatOptie} from '@/lib/bezichtigingen/planning';
import {maakRondgangWijziging,rondgangVan,type BezoekWijziging} from '@/lib/bezichtigingen/rondgang';
const labels:Record<Interesse,string>={onbekend:'Onbekend',geen:'Geen interesse',twijfel:'Twijfel',serieus:'Serieuze interesse',koopvoorstel:'Bereid tot koopvoorstel'};
const antwoorden:{value:ChecklistAntwoord;label:string}[]=[{value:'open',label:'Open'},{value:'besproken',label:'Besproken'},{value:'niet_van_toepassing',label:'N.v.t.'}];
const inputClass='w-full min-w-0 min-h-11 rounded-lg border border-input bg-background/80 p-3 text-base sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
type Props={bezoek:Bezoek;kandidaat?:KandidaatOptie;relaties:{id:string;naam:string}[];contactpersonen:{id:string;naam:string}[];onSave:(id:string,revisie:number,payload:BezoekWijziging)=>Promise<Bezoek>;onClose:()=>void};
export default function BezichtigingRondgang({bezoek,kandidaat,relaties,contactpersonen,onSave,onClose}:Props){
 const [versie,setVersie]=useState(bezoek);
 const [input,setInput]=useState(()=>rondgangVan(bezoek));
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [melding,setMelding]=useState('');
 const [bevestig,setBevestig]=useState<Status|null>(null);
 const pending=useRef(false);
 const actief=versie.status==='gepland'||versie.status==='in_uitvoering';
 const gewijzigd=JSON.stringify(input)!==JSON.stringify(rondgangVan(versie));
 const verouderd=bezoek.revisie>versie.revisie;
 const voortgang=voorbereidingVoortgang(versie.checklist_snapshot,input.antwoorden);
 function sluit(){if(gewijzigd&&!window.confirm('Niet-opgeslagen wijzigingen verlaten?'))return;onClose();}
 async function save(status:Status){
  if(pending.current||verouderd)return;
  pending.current=true;setBusy(true);setError('');setMelding('');
  try{
   const next=await onSave(versie.id,versie.revisie,maakRondgangWijziging(versie,input,status));
   setVersie(next);setInput(rondgangVan(next));setBevestig(null);setMelding(status==='afgerond'?'Bezichtiging afgerond.':'Registratie opgeslagen.');
  }catch(e){setError(e instanceof Error?e.message:'Opslaan mislukt.');}
  finally{pending.current=false;setBusy(false);}
 }
 return <section className="mx-auto max-w-5xl min-w-0 space-y-5 pb-6">
  <Button variant="ghost" className="min-h-11" onClick={sluit} disabled={busy}><ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true"/>Terug naar overzicht</Button>
  <header className="rounded-2xl border bg-card p-5 space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold tracking-wide uppercase text-muted-foreground">Bezichtigingsdossier</p><span className="rounded-full bg-muted px-3 py-1 text-xs font-medium">{STATUS_LABELS[versie.status]}</span></div>
    <h2 className="text-xl font-semibold break-words sm:text-2xl">{kandidaat?.objectNaam??'Bezichtiging'}</h2>
    <p>{kandidaat?.relatieNaam??'Kandidaat niet beschikbaar'}</p>
    <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true"/>{toonBezoektijd(versie.gepland_op)} · {TYPE_LABELS[versie.vastgoedtype]}</p><div className="grid gap-3 sm:grid-cols-2">
    {kandidaat&&<p className="rounded-xl bg-muted/50 p-3 text-sm">Fee: {kandidaat.feeAkkoord?'Akkoord volgens pipeline':'Niet als akkoord geregistreerd'}</p>}
    {kandidaat?.vraagprijs!=null&&<p className="rounded-xl bg-muted/50 p-3 text-sm">Vraagprijs: {new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(kandidaat.vraagprijs)}</p>}
    </div>{kandidaat&&<Link className="inline-block text-sm underline underline-offset-4" to={'/objecten/'+kandidaat.objectId} onClick={e=>{if(gewijzigd&&!window.confirm('Niet-opgeslagen wijzigingen verlaten?'))e.preventDefault();}}>Objectdossier bekijken</Link>}
    {versie.doel&&<p className="text-sm">Doel: {versie.doel}</p>}
    {actief&&versie.status==='gepland'&&<div className="border-t pt-3"><Button className="min-h-11 w-full sm:w-auto" disabled={busy||verouderd} onClick={()=>save('in_uitvoering')}><Play className="mr-2 h-4 w-4" aria-hidden="true"/>Start bezichtiging</Button></div>}
  </header>
  {verouderd&&<div role="alert" className="space-y-2 text-sm"><p>Er is een nieuwere registratie. Je wijzigingen worden niet overschreven.</p><Button variant="outline" onClick={()=>{if(!gewijzigd||window.confirm('Lokale wijzigingen vervangen door de actuele versie?')){setVersie(bezoek);setInput(rondgangVan(bezoek));setBevestig(null);setError('');}}}>Actuele versie laden</Button></div>}
  <details className="rounded-xl border bg-card p-4"><summary className="cursor-pointer font-medium">Aanwezigen, contactpersonen en bijlagen</summary><div className="mt-4 grid gap-3 lg:grid-cols-2">
  <BezichtigingAanwezigen bezoek={versie} relaties={relaties} primaryId={kandidaat?.relatieId} disabled={busy||verouderd}/>
  <BezichtigingAanwezigen bezoek={versie} relaties={contactpersonen} contactpersonen disabled={busy||verouderd}/>
  <BezichtigingBijlagen bezoek={versie} disabled={busy||verouderd}/>
  </div></details>
  {!actief&&<BezichtigingVerslag bezoek={versie} kandidaat={kandidaat}/>}
  <fieldset disabled={!actief||busy||verouderd} className="min-w-0 space-y-5">
    <section className="rounded-2xl border bg-card p-4 sm:p-5 space-y-3">
    <div className="flex items-start gap-3"><ClipboardCheck className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true"/><div><h3 className="font-semibold">Gespreksleidraad · {voortgang.verwerkt}/{voortgang.totaal}</h3><p className="text-xs text-muted-foreground">Afvinken is optioneel. Je kunt altijd direct afronden.</p></div></div><div className="h-1.5 rounded-full bg-muted overflow-hidden" role="progressbar" aria-label="Gespreksleidraad" aria-valuenow={voortgang.verwerkt} aria-valuemax={voortgang.totaal||1}><div className="h-full rounded-full bg-primary transition-all" style={{width:voortgang.totaal?100*voortgang.verwerkt/voortgang.totaal+'%':'0%'}}/></div><div className="space-y-2">
    {versie.checklist_snapshot.map(item=><div key={item.key} className="rounded-xl border bg-background/40 p-3 space-y-2"><p className="text-sm font-medium">{item.label}</p>
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={item.label}>{antwoorden.map(a=><Button type="button" key={a.value} size="sm" className="min-h-10 px-2 whitespace-normal" variant={(input.antwoorden[item.key]??'open')===a.value?'default':'outline'} aria-pressed={(input.antwoorden[item.key]??'open')===a.value} onClick={()=>setInput(x=>({...x,antwoorden:{...x.antwoorden,[item.key]:a.value}}))}>{a.label}</Button>)}</div>
    </div>)}
    </div></section><section className="rounded-2xl border bg-card p-4 sm:p-5 space-y-4"><h3 className="flex gap-2 items-center font-semibold"><MessageSquare className="h-5 w-5 text-muted-foreground" aria-hidden="true"/>Notities</h3>
    <label className="block space-y-1 text-sm">Observaties<textarea className={inputClass} rows={4} value={input.observaties} onChange={e=>setInput(x=>({...x,observaties:e.target.value}))}/></label>
    </section><section className="rounded-2xl border bg-card p-4 sm:p-5 space-y-4"><h3 className="flex gap-2 items-center font-semibold"><TrendingUp className="h-5 w-5 text-muted-foreground" aria-hidden="true"/>Commerciële beoordeling</h3><div className="grid gap-4 sm:grid-cols-2">
    <label className="block space-y-1 text-sm">Interesse<select className={inputClass} value={input.interesse} onChange={e=>setInput(x=>({...x,interesse:e.target.value as Interesse}))}>{INTERESSE.map(i=><option key={i} value={i}>{labels[i]}</option>)}</select></label>
    <label className="block space-y-1 text-sm">Prijsverwachting koper (€; geen bod)<input inputMode="decimal" className={inputClass} value={input.prijs} onChange={e=>setInput(x=>({...x,prijs:e.target.value}))}/></label>
    </div><label className="block space-y-1 text-sm">Bezwaren<textarea className={inputClass} rows={2} value={input.bezwaren} onChange={e=>setInput(x=>({...x,bezwaren:e.target.value}))}/></label>
    <label className="block space-y-1 text-sm">Aankoopvoorwaarden<textarea className={inputClass} rows={2} value={input.voorwaarden} onChange={e=>setInput(x=>({...x,voorwaarden:e.target.value}))}/></label>
    </section><section className="rounded-2xl border bg-card p-4 sm:p-5 space-y-4"><h3 className="flex gap-2 items-center font-semibold"><CalendarCheck className="h-5 w-5 text-muted-foreground" aria-hidden="true"/>Vervolgafspraak (optioneel)</h3>
    {kandidaat?.vervolgactie&&<div className="rounded-md border p-3 text-sm space-y-1">
      <p className="font-medium">Bestaande volgende actie</p>
      <p>{kandidaat.vervolgactie} {kandidaat.vervolgdatum&&' · '+kandidaat.vervolgdatum}</p>
      <p className="text-muted-foreground">Laat de nieuwe vervolgvelden leeg om deze actie te behouden. Wijzig een bestaande actie bewust in het kandidaatdossier.</p>
    </div>}
    <label className="block space-y-1 text-sm">Afgesproken vervolg<input className={inputClass} maxLength={300} value={input.vervolgactie} onChange={e=>setInput(x=>({...x,vervolgactie:e.target.value}))} placeholder="Bijv. Schriftelijk koopvoorstel opvragen"/></label>
    <label className="block space-y-1 text-sm">Uiterlijk op<input className={inputClass} type="date" value={input.vervolgdatum} onChange={e=>setInput(x=>({...x,vervolgdatum:e.target.value}))}/></label>
    <p className="text-xs text-muted-foreground">Bij afronding wordt de afgesproken actie aan de bestaande kandidaatopvolging gekoppeld. Geen automatische e-mail of bieding.</p>
  </section></fieldset>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  {melding&&<p role="status" className="flex gap-2 items-center rounded-xl border bg-card p-3 text-sm"><CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true"/>{melding}</p>}
  {versie.status==='afgerond'&&kandidaat&&<Link className="inline-block text-sm underline" to={'/objecten/'+kandidaat.objectId+'?tab=dealflow#biedingen'}>Naar bestaande biedingenmodule</Link>}
  {actief&&<div className="sticky bottom-2 z-10 rounded-xl border bg-card p-3 shadow-lg space-y-2" role="region" aria-label="Bezichtigingsacties">
    <div className="flex items-center justify-between gap-2"><p className="text-xs text-muted-foreground">{busy?'Bezig met opslaan…':gewijzigd?'Niet-opgeslagen wijzigingen':'Registratie opgeslagen'}</p><details className="relative"><summary className="flex cursor-pointer items-center gap-1 text-xs font-medium"><MoreHorizontal className="h-5 w-5" aria-hidden="true"/>Meer</summary><div className="absolute right-0 bottom-full z-20 mb-2 min-w-[164px] rounded-lg border bg-card p-2 shadow-lg">{(['geannuleerd','niet_verschenen'] as const).filter(s=>magOvergaan(versie.status,s)).map(s=><Button key={s} size="sm" className="w-full justify-start" variant="ghost" disabled={busy||verouderd} onClick={()=>setBevestig(s)}>{STATUS_LABELS[s]}</Button>)}</div></details></div><div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 sm:flex sm:justify-end">
      <Button className="min-h-11" disabled={busy||verouderd||!gewijzigd} variant="outline" onClick={()=>save(versie.status)}><Save className="mr-2 h-4 w-4" aria-hidden="true"/>Opslaan</Button>
      <Button className="min-h-11 min-w-0 px-3 whitespace-normal sm:w-auto" disabled={busy||verouderd} onClick={()=>save('afgerond')}>Bezichtiging afronden</Button>
    </div>
    
    {bevestig&&<div className="border rounded-md p-3 space-y-2"><p className="text-sm">Registratie sluiten als {STATUS_LABELS[bevestig].toLowerCase()}?</p><Button disabled={busy||verouderd} onClick={()=>save(bevestig)}>Bevestigen</Button> <Button variant="outline" disabled={busy} onClick={()=>setBevestig(null)}>Terug</Button></div>}
  </div>}
 </section>;
}
