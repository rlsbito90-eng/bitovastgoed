import {useEffect,useRef,useState} from 'react';
import {registrationProofRefs,type RegistrationProofRef} from './pilotRegistrationProofRefs';
export default function RegistrationProofLinks({items,download}:{items:RegistrationProofRef[]|undefined;download?:(proof:string)=>Promise<void>}){
 const [busy,setBusy]=useState<string|null>(null),[error,setError]=useState(false);
 const pending=useRef(false),active=useRef(true);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 if(!download||!items?.length)return null;
 const parsed=registrationProofRefs.safeParse(items);if(!parsed.success)return null;
 async function save(proof:string){
  if(pending.current||!download)return;pending.current=true;setBusy(proof);setError(false);
  try{await download(proof);}catch{if(active.current)setError(true);}finally{pending.current=false;if(active.current)setBusy(null);}
 }
 return <section aria-label="Juridische registratiebewijzen" className="space-y-2 border rounded-md p-3">
  <h4>Juridisch registratiebewijs</h4>
  <p>Historisch bewijs van NDA, gebruiksvoorwaarden en verstrekte privacy-informatie. Geen automatisch toegangsrecht.</p>
  {parsed.data.map(r=><div key={r.bewijs} className="space-y-1">
   <p>{new Date(r.datum).toLocaleString('nl-NL',{timeZone:'Europe/Amsterdam'})} · Gebruiksvoorwaarden v{r.termsVersion} · Privacyverklaring v{r.privacyVersion}</p>
   <button type="button" className="secondary border rounded-md px-3 py-2" disabled={busy!==null} onClick={()=>void save(r.bewijs)}>{busy===r.bewijs?'PDF laden…':'Registratiebewijs downloaden'}</button>
  </div>)}
  {error&&<p role="alert">Registratiebewijs niet beschikbaar.</p>}
 </section>;
}
