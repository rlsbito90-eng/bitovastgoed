import {Copy,FileText,LockKeyhole,Mail} from 'lucide-react';
import {useState,type ReactNode} from 'react';
import {Button} from '@/components/ui/button';
import {internVerslag,verkoperConcept,INTERESSE_LABELS} from '@/lib/bezichtigingen/verslag';
import {STATUS_LABELS,TYPE_LABELS,toonBezoektijd,type Bezoek,type KandidaatOptie} from '@/lib/bezichtigingen/planning';
const answerLabels={open:'Open',besproken:'Besproken',niet_van_toepassing:'N.v.t.'} as const;
function Item({label,children}:{label:string;children:ReactNode}){
 return <div className="min-w-0"><dt className="text-xs font-medium text-muted-foreground">{label}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed">{children||'Niet vastgelegd'}</dd></div>;
}
export default function BezichtigingVerslag({bezoek,kandidaat}:{bezoek:Bezoek;kandidaat?:KandidaatOptie}){
 const [extern,setExtern]=useState('');
 const [melding,setMelding]=useState('');
 const intern=internVerslag(bezoek,kandidaat),concept=verkoperConcept(extern);
 async function kopieer(text:string){try{await navigator.clipboard.writeText(text);setMelding('Gekopieerd.');}catch{setMelding('Kopiëren mislukt. Selecteer de tekst handmatig.');}}
 return <section className="min-w-0 space-y-4">
  <header className="flex items-center gap-3"><FileText className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true"/><div><h3 className="text-lg font-semibold">Bezichtigingsverslag</h3><p className="text-sm text-muted-foreground">Interne registratie en externe terugkoppeling.</p></div></header>
  <details open className="overflow-hidden rounded-xl border bg-card"><summary className="cursor-pointer border-b px-4 py-4 text-sm font-semibold">Intern verslag (vertrouwelijk)</summary>
   <div className="p-4 sm:p-6 space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4"><div><p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground"><LockKeyhole className="h-3.5 w-3.5" aria-hidden="true"/>Intern dossier</p><p className="mt-2 text-lg font-semibold break-words">{kandidaat?.objectNaam??'Object niet beschikbaar'}</p><p className="text-sm text-muted-foreground">{kandidaat?.relatieNaam??'Kandidaat niet beschikbaar'}</p></div><Button variant="outline" size="sm" className="min-h-10" onClick={()=>kopieer(intern)}><Copy className="mr-2 h-4 w-4" aria-hidden="true"/>Intern verslag kopiëren</Button></div>
    <dl className="grid gap-4 sm:grid-cols-2"><Item label="Datum en tijd">{toonBezoektijd(bezoek.gepland_op)}</Item><Item label="Status">{STATUS_LABELS[bezoek.status]}</Item><Item label="Vastgoedtype">{TYPE_LABELS[bezoek.vastgoedtype]}</Item><Item label="Doel">{bezoek.doel}</Item></dl>
    <section className="border-t pt-4"><h4 className="mb-3 text-sm font-semibold">Commerciële beoordeling</h4><dl className="grid gap-4 sm:grid-cols-2"><Item label="Interesse">{INTERESSE_LABELS[bezoek.interesse]}</Item><Item label="Prijsverwachting (geen bod)">{bezoek.prijsverwachting_eur==null?null:new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(bezoek.prijsverwachting_eur)}</Item><Item label="Bezwaren">{bezoek.bezwaren}</Item><Item label="Aankoopvoorwaarden">{bezoek.aankoopvoorwaarden}</Item></dl></section>
    <section className="border-t pt-4"><h4 className="mb-2 text-sm font-semibold">Observaties</h4><p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{bezoek.observaties||'Niet vastgelegd'}</p></section>
    <section className="rounded-lg border bg-muted/30 p-4"><h4 className="mb-2 text-sm font-semibold">Afgesproken vervolg</h4><p className="break-words text-sm">{bezoek.vervolgactie||'Geen vervolgafspraak vastgelegd'}</p>{bezoek.vervolgdatum&&<p className="mt-1 text-xs text-muted-foreground">Uiterlijk {bezoek.vervolgdatum.split('-').reverse().join('-')}</p>}</section>
    <details><summary className="cursor-pointer text-sm font-medium">Gespreksleidraad · {bezoek.checklist_snapshot.length} punten</summary><dl className="mt-3 divide-y">{bezoek.checklist_snapshot.map(i=><div key={i.key} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><dt className="min-w-0 break-words">{i.label}</dt><dd className="text-xs text-muted-foreground">{answerLabels[bezoek.checklist_antwoorden[i.key]??'open']}</dd></div>)}</dl></details>
   </div>
  </details>
  {bezoek.status==='afgerond'&&<details className="overflow-hidden rounded-xl border bg-card"><summary className="cursor-pointer border-b px-4 py-4 text-sm font-semibold">Terugkoppeling aan verkoper opstellen</summary>
   <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-2">
    <div className="space-y-3"><h4 className="flex items-center gap-2 text-sm font-semibold"><Mail className="h-4 w-4" aria-hidden="true"/>Concept opstellen</h4><p className="text-xs leading-relaxed text-muted-foreground">Schrijf uitsluitend wat de verkoper mag weten. Interne notities, kopergegevens en prijsverwachtingen worden niet automatisch overgenomen.</p><label className="block text-sm font-medium">Externe terugkoppeling<textarea className="mt-2 w-full min-w-0 rounded-lg border bg-background p-3 text-base sm:text-sm" rows={6} value={extern} onChange={e=>setExtern(e.target.value)}/></label></div>
    <div className="min-w-0 space-y-3"><p className="text-sm font-semibold">Voorbeeldbericht</p>{concept?<pre className="whitespace-pre-wrap break-words rounded-lg border bg-background p-4 text-sm leading-relaxed font-sans">{concept}</pre>:<p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Vul links of hierboven een terugkoppeling in.</p>}<Button className="min-h-11" disabled={!concept} onClick={()=>kopieer(concept)}><Copy className="mr-2 h-4 w-4" aria-hidden="true"/>Concept kopiëren</Button><p className="text-xs text-muted-foreground">Niets wordt automatisch verstuurd of opgeslagen.</p></div>
   </div>
  </details>}
  {melding&&<p role="status" className="text-sm">{melding}</p>}
 </section>;
}
