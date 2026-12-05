import BezichtigingBijlagen from './BezichtigingBijlagen';
import BezichtigingAanwezigen from './BezichtigingAanwezigen';
import {useRef,useState} from 'react';
import BezichtigingVerslag from './BezichtigingVerslag';
import {Link} from 'react-router-dom';
import {Button} from '@/components/ui/button';
import {INTERESSE,voorbereidingVoortgang,magOvergaan,type Status,type Interesse,type ChecklistAntwoord} from '@/lib/bezichtigingen/model';
import {STATUS_LABELS,TYPE_LABELS,toonBezoektijd,type Bezoek,type KandidaatOptie} from '@/lib/bezichtigingen/planning';
import {maakRondgangWijziging,rondgangVan,type BezoekWijziging} from '@/lib/bezichtigingen/rondgang';
const labels:Record<Interesse,string>={onbekend:'Onbekend',geen:'Geen interesse',twijfel:'Twijfel',serieus:'Serieuze interesse',koopvoorstel:'Bereid tot koopvoorstel'};
const antwoorden:{value:ChecklistAntwoord;label:string}[]=[{value:'open',label:'Open'},{value:'besproken',label:'Besproken'},{value:'niet_van_toepassing',label:'N.v.t.'}];
const inputClass='w-full rounded-md border border-input bg-background p-3 text-sm';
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
 return <section className="section-card space-y-4 p-4 sm:p-6">
  <Button variant="outline" onClick={sluit} disabled={busy}>Terug naar overzicht</Button>
  <div className="space-y-1">
    <h2 className="section-title">{kandidaat?.objectNaam??'Bezichtiging'}</h2>
    <p>{kandidaat?.relatieNaam??'Kandidaat niet beschikbaar'}</p>
    <p className="text-sm text-muted-foreground">{toonBezoektijd(versie.gepland_op)} · {STATUS_LABELS[versie.status]} · {TYPE_LABELS[versie.vastgoedtype]}</p>
    {kandidaat&&<p className="text-sm">Fee: {kandidaat.feeAkkoord?'Akkoord volgens pipeline':'Niet als akkoord geregistreerd'}</p>}
    {kandidaat?.vraagprijs!=null&&<p className="text-sm">Vraagprijs: {new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(kandidaat.vraagprijs)}</p>}
    {kandidaat&&<Link className="text-sm underline" to={'/objecten/'+kandidaat.objectId} onClick={e=>{if(gewijzigd&&!window.confirm('Niet-opgeslagen wijzigingen verlaten?'))e.preventDefault();}}>Objectdossier bekijken</Link>}
    {versie.doel&&<p className="text-sm">Doel: {versie.doel}</p>}
  </div>
  {verouderd&&<div role="alert" className="space-y-2 text-sm"><p>Er is een nieuwere registratie. Je wijzigingen worden niet overschreven.</p><Button variant="outline" onClick={()=>{if(!gewijzigd||window.confirm('Lokale wijzigingen vervangen door de actuele versie?')){setVersie(bezoek);setInput(rondgangVan(bezoek));setBevestig(null);setError('');}}}>Actuele versie laden</Button></div>}
  <BezichtigingAanwezigen bezoek={versie} relaties={relaties} primaryId={kandidaat?.relatieId} disabled={busy||verouderd}/>
  <BezichtigingAanwezigen bezoek={versie} relaties={contactpersonen} contactpersonen disabled={busy||verouderd}/>
  <BezichtigingBijlagen bezoek={versie} disabled={busy||verouderd}/>
  <fieldset disabled={!actief||busy||verouderd} className="space-y-4">
    <div><h3 className="font-medium">Gespreksleidraad · {voortgang.verwerkt}/{voortgang.totaal}</h3>
      <p className="text-xs text-muted-foreground">Afvinken is optioneel.</p>
    </div>
    {versie.checklist_snapshot.map(item=><div key={item.key} className="rounded-md border p-3 space-y-2"><p className="text-sm font-medium">{item.label}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={item.label}>{antwoorden.map(a=><Button type="button" key={a.value} size="sm" variant={(input.antwoorden[item.key]??'open')===a.value?'default':'outline'} aria-pressed={(input.antwoorden[item.key]??'open')===a.value} onClick={()=>setInput(x=>({...x,antwoorden:{...x.antwoorden,[item.key]:a.value}}))}>{a.label}</Button>)}</div>
    </div>)}
    <label className="block space-y-1 text-sm">Observaties<textarea className={inputClass} rows={4} value={input.observaties} onChange={e=>setInput(x=>({...x,observaties:e.target.value}))}/></label>
    <h3 className="font-medium">Commerciële beoordeling</h3>
    <label className="block space-y-1 text-sm">Interesse<select className={inputClass} value={input.interesse} onChange={e=>setInput(x=>({...x,interesse:e.target.value as Interesse}))}>{INTERESSE.map(i=><option key={i} value={i}>{labels[i]}</option>)}</select></label>
    <label className="block space-y-1 text-sm">Prijsverwachting koper (€; geen bod)<input inputMode="decimal" className={inputClass} value={input.prijs} onChange={e=>setInput(x=>({...x,prijs:e.target.value}))}/></label>
    <label className="block space-y-1 text-sm">Bezwaren<textarea className={inputClass} rows={2} value={input.bezwaren} onChange={e=>setInput(x=>({...x,bezwaren:e.target.value}))}/></label>
    <label className="block space-y-1 text-sm">Aankoopvoorwaarden<textarea className={inputClass} rows={2} value={input.voorwaarden} onChange={e=>setInput(x=>({...x,voorwaarden:e.target.value}))}/></label>
      <h3 className="font-medium">Vervolgafspraak (optioneel)</h3>
    {kandidaat?.vervolgactie&&<div className="rounded-md border p-3 text-sm space-y-1">
      <p className="font-medium">Bestaande volgende actie</p>
      <p>{kandidaat.vervolgactie} {kandidaat.vervolgdatum&&' · '+kandidaat.vervolgdatum}</p>
      <p className="text-muted-foreground">Laat de nieuwe vervolgvelden leeg om deze actie te behouden. Wijzig een bestaande actie bewust in het kandidaatdossier.</p>
    </div>}
    <label className="block space-y-1 text-sm">Afgesproken vervolg<input className={inputClass} maxLength={300} value={input.vervolgactie} onChange={e=>setInput(x=>({...x,vervolgactie:e.target.value}))} placeholder="Bijv. Schriftelijk koopvoorstel opvragen"/></label>
    <label className="block space-y-1 text-sm">Uiterlijk op<input className={inputClass} type="date" value={input.vervolgdatum} onChange={e=>setInput(x=>({...x,vervolgdatum:e.target.value}))}/></label>
    <p className="text-xs text-muted-foreground">Bij afronding wordt de afgesproken actie aan de bestaande kandidaatopvolging gekoppeld. Geen automatische e-mail of bieding.</p>
  </fieldset>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  {melding&&<p role="status" className="text-sm">{melding}</p>}
  {!actief&&<BezichtigingVerslag bezoek={versie} kandidaat={kandidaat}/>}
  {versie.status==='afgerond'&&kandidaat&&<Link className="inline-block text-sm underline" to={'/objecten/'+kandidaat.objectId+'?tab=dealflow#biedingen'}>Naar bestaande biedingenmodule</Link>}
  {actief&&<div className="space-y-2">
    <div className="flex flex-wrap gap-2">
      <Button disabled={busy||verouderd||!gewijzigd} variant="outline" onClick={()=>save(versie.status)}>Opslaan</Button>
      {versie.status==='gepland'&&<Button disabled={busy||verouderd} variant="outline" onClick={()=>save('in_uitvoering')}>Start bezichtiging</Button>}
      <Button disabled={busy||verouderd} onClick={()=>save('afgerond')}>Bezichtiging afronden</Button>
    </div>
    <div className="flex flex-wrap gap-2">{(['geannuleerd','niet_verschenen'] as const).filter(s=>magOvergaan(versie.status,s)).map(s=><Button key={s} size="sm" variant="ghost" disabled={busy||verouderd} onClick={()=>setBevestig(s)}>{STATUS_LABELS[s]}</Button>)}</div>
    {bevestig&&<div className="border rounded-md p-3 space-y-2"><p className="text-sm">Registratie sluiten als {STATUS_LABELS[bevestig].toLowerCase()}?</p><Button disabled={busy||verouderd} onClick={()=>save(bevestig)}>Bevestigen</Button> <Button variant="outline" disabled={busy} onClick={()=>setBevestig(null)}>Terug</Button></div>}
  </div>}
 </section>;
}
