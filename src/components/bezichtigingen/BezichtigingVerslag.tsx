import {FileText} from 'lucide-react';
import {useState} from 'react';
import {Button} from '@/components/ui/button';
import {internVerslag,verkoperConcept} from '@/lib/bezichtigingen/verslag';
import type {Bezoek,KandidaatOptie} from '@/lib/bezichtigingen/planning';
export default function BezichtigingVerslag({bezoek,kandidaat}:{bezoek:Bezoek;kandidaat?:KandidaatOptie}){
 const [extern,setExtern]=useState('');
 const [melding,setMelding]=useState('');
 const intern=internVerslag(bezoek,kandidaat),concept=verkoperConcept(extern);
 async function kopieer(text:string){try{await navigator.clipboard.writeText(text);setMelding('Gekopieerd.');}catch{setMelding('Kopiëren mislukt. Selecteer de tekst handmatig.');}}
 return <section className="rounded-2xl border bg-card p-4 sm:p-5 space-y-4">
  <h3 className="flex items-center gap-2 font-semibold"><FileText className="h-5 w-5 text-muted-foreground" aria-hidden="true"/>Bezichtigingsverslag</h3><p className="text-sm text-muted-foreground">Interne registratie en externe terugkoppeling blijven gescheiden.</p>
  <details className="rounded-xl border bg-muted/25 p-4"><summary className="cursor-pointer text-sm font-medium">Intern verslag (vertrouwelijk)</summary><pre className="whitespace-pre-wrap break-words rounded-lg bg-background p-3 text-sm my-3 font-sans">{intern}</pre><Button variant="outline" onClick={()=>kopieer(intern)}>Intern verslag kopiëren</Button></details>
  {bezoek.status==='afgerond'&&<details className="rounded-xl border p-4"><summary className="cursor-pointer text-sm font-medium">Terugkoppeling aan verkoper opstellen</summary>
   <p className="text-sm text-muted-foreground my-2">Schrijf uitsluitend wat de verkoper mag weten. Interne notities, kopergegevens en prijsverwachtingen worden niet automatisch overgenomen. Niets wordt verstuurd of opgeslagen.</p>
   <label className="block text-sm">Externe terugkoppeling<textarea className="w-full rounded-md border bg-background p-3" rows={4} value={extern} onChange={e=>setExtern(e.target.value)}/></label>
   {concept&&<pre className="whitespace-pre-wrap break-words rounded-lg bg-muted/30 p-4 text-sm font-sans my-3">{concept}</pre>}
   <Button variant="outline" disabled={!concept} onClick={()=>kopieer(concept)}>Concept kopiëren</Button>
  </details>}
  {melding&&<p role="status" className="text-sm">{melding}</p>}
 </section>;
}
