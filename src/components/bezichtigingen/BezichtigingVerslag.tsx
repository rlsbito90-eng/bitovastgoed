import {useState} from 'react';
import {Button} from '@/components/ui/button';
import {internVerslag,verkoperConcept} from '@/lib/bezichtigingen/verslag';
import type {Bezoek,KandidaatOptie} from '@/lib/bezichtigingen/planning';
export default function BezichtigingVerslag({bezoek,kandidaat}:{bezoek:Bezoek;kandidaat?:KandidaatOptie}){
 const [extern,setExtern]=useState('');
 const [melding,setMelding]=useState('');
 const intern=internVerslag(bezoek,kandidaat),concept=verkoperConcept(extern);
 async function kopieer(text:string){try{await navigator.clipboard.writeText(text);setMelding('Gekopieerd.');}catch{setMelding('Kopiëren mislukt. Selecteer de tekst handmatig.');}}
 return <section className="space-y-3 border-t pt-4">
  <h3 className="font-medium">Bezichtigingsverslag</h3>
  <details><summary className="cursor-pointer text-sm">Intern verslag (vertrouwelijk)</summary><pre className="whitespace-pre-wrap break-words text-sm my-3 font-sans">{intern}</pre><Button variant="outline" onClick={()=>kopieer(intern)}>Intern verslag kopiëren</Button></details>
  {bezoek.status==='afgerond'&&<details><summary className="cursor-pointer text-sm">Terugkoppeling aan verkoper opstellen</summary>
   <p className="text-sm text-muted-foreground my-2">Schrijf uitsluitend wat de verkoper mag weten. Interne notities, kopergegevens en prijsverwachtingen worden niet automatisch overgenomen. Niets wordt verstuurd of opgeslagen.</p>
   <label className="block text-sm">Externe terugkoppeling<textarea className="w-full rounded-md border bg-background p-3" rows={4} value={extern} onChange={e=>setExtern(e.target.value)}/></label>
   {concept&&<pre className="whitespace-pre-wrap break-words text-sm font-sans my-2">{concept}</pre>}
   <Button variant="outline" disabled={!concept} onClick={()=>kopieer(concept)}>Concept kopiëren</Button>
  </details>}
  {melding&&<p role="status" className="text-sm">{melding}</p>}
 </section>;
}
