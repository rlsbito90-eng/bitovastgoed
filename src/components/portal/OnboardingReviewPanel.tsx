import {useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import type {maakOnboardingReviewClient,OnboardingReviewWorkspace,OnboardingApproval} from '@/lib/portal/onboardingReviewClient';
type Client=ReturnType<typeof maakOnboardingReviewClient>;
export default function OnboardingReviewPanel({client,accountId,revision,contact,emailVerified,onApproved,disabled}:{client:Client;accountId:string;revision:number;contact:{relatieId:string;contactpersoonId:string;label:string}|undefined;emailVerified:boolean;onApproved?:(r:OnboardingApproval)=>void;disabled:boolean}){
 const [workspace,setWorkspace]=useState<OnboardingReviewWorkspace|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[party,setParty]=useState(false),[authority,setAuthority]=useState(false),[reference,setReference]=useState(''),[done,setDone]=useState(false);
 const seq=useRef(0),locked=useRef(false);
 useEffect(()=>{seq.current++;setWorkspace(null);setBusy(false);setError('');setDone(false);setParty(false);setAuthority(false);setReference('');return()=>{seq.current++;};},[accountId,revision,client]);
 useEffect(()=>{setParty(false);setAuthority(false);setReference('');},[contact?.relatieId,contact?.contactpersoonId]);
 async function load(){if(locked.current)return;const n=++seq.current;locked.current=true;setBusy(true);setError('');setParty(false);setAuthority(false);setReference('');
  try{const w=await client.read(accountId);if(n===seq.current){if(w.revision!==revision)throw Error('Dossier gewijzigd. Vernieuw de lijst.');setWorkspace(w);}}catch(e){if(n===seq.current){setWorkspace(null);setError(e instanceof Error?e.message:'Dossier niet beschikbaar');}}finally{locked.current=false;if(n===seq.current)setBusy(false);}
 }
 const proof=workspace?.bewijs;
 async function approve(){if(disabled||done||busy||locked.current||!emailVerified||!contact||!proof?.actueel||!party||!authority||!reference.trim()||workspace?.revision!==revision)return;
  const n=++seq.current;locked.current=true;setBusy(true);setError('');
  try{const result=await client.approve({actie:'goedkeuren',accountId,expectedRevision:revision,bewijs:proof.id,relatieId:contact.relatieId,contactpersoonId:contact.contactpersoonId,partij:proof.partij,bevoegdheidGecontroleerd:true,partijGecontroleerd:true,referentie:reference.trim()});if(n===seq.current){setDone(true);setWorkspace(null);onApproved?.(result);}}
  catch(e){if(n===seq.current){setError(e instanceof Error?e.message:'Goedkeuring niet bevestigd');setWorkspace(null);setParty(false);setAuthority(false);}}finally{locked.current=false;if(n===seq.current)setBusy(false);}
 }
 return <section className="rounded-md border p-3 space-y-3 min-w-0" aria-label="Registratieakkoord controleren">
 <h3 className="font-medium">Registratieakkoord controleren</h3>
 {done?<p role="status">Account goedgekeurd. Oorspronkelijk NDA-akkoord behouden. Vernieuw het dossier.</p>:<>
 <Button variant="outline" size="sm" disabled={busy||disabled} onClick={()=>void load()}>{busy?'Verwerken…':'Registratiebewijs laden'}</Button>
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 {workspace&&!proof&&<p className="text-sm">Geen registratieakkoord. Goedkeuring geblokkeerd.</p>}
 {proof&&<><p className="text-sm">{proof.actueel?'Actuele NDA aanvaard':'NDA verouderd. Nieuw akkoord vereist.'}</p>
 <dl className="grid gap-1 text-sm break-words"><dt>Contractspartij</dt><dd>{proof.partij.naam}</dd><dt>Vestigingsadres</dt><dd>{proof.partij.adres}</dd><dt>Land en registratienummer</dt><dd>{proof.partij.land} · {proof.partij.registratienummer}</dd><dt>Vertegenwoordiger</dt><dd>{proof.partij.vertegenwoordiger}</dd><dt>Akkoord ontvangen</dt><dd>{new Date(proof.datum).toLocaleString('nl-NL')}</dd></dl>
 <p className="text-xs text-muted-foreground break-all">Bewijsnummer: {proof.id}</p>
 <fieldset disabled={busy||disabled||!proof.actueel||!contact||!emailVerified} className="space-y-2"><legend className="text-sm font-medium">Onafhankelijke interne controle</legend><p className="text-sm">Koppeling: {contact?.label??'Nog niet geselecteerd'}</p>
 <label className="flex gap-2 items-start text-sm"><input type="checkbox" checked={party} onChange={e=>setParty(e.target.checked)}/>Ik heb de juridische partijgegevens onafhankelijk gecontroleerd en bevestigd dat deze bij de gekozen CRM-relatie horen.</label>
 <label className="flex gap-2 items-start text-sm"><input type="checkbox" checked={authority} onChange={e=>setAuthority(e.target.checked)}/>Ik heb de identiteit en vertegenwoordigingsbevoegdheid gecontroleerd.</label>
 <label className="block text-sm">Controle-/bewijsreferentie<input className="block w-full border rounded-md p-2 bg-background" maxLength={500} value={reference} onChange={e=>setReference(e.target.value)}/></label>
 <Button disabled={!party||!authority||!reference.trim()||busy||disabled||!contact||!emailVerified||!proof.actueel} onClick={()=>void approve()}>Account goedkeuren en akkoord koppelen</Button></fieldset>
 </>}
 </>}
 </section>;
}
