import {useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import type {maakOnboardingReviewClient,ReactivationWorkspace,ReactivationResult} from '@/lib/portal/onboardingReviewClient';
type Client=Pick<ReturnType<typeof maakOnboardingReviewClient>,'readReactivation'|'reactivate'>;
export default function AccountReactivationPanel({client,accountId,revision,emailVerified,disabled,onReactivated}:{client:Client;accountId:string;revision:number;emailVerified:boolean;disabled:boolean;onReactivated?:(r:ReactivationResult)=>void}){
 const [workspace,setWorkspace]=useState<ReactivationWorkspace|null>(null),[checked,setChecked]=useState(false),[reference,setReference]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState(false);
 const seq=useRef(0),lock=useRef(false);
 useEffect(()=>{seq.current++;setWorkspace(null);setChecked(false);setReference('');setBusy(false);setError('');setDone(false);return()=>{seq.current++;};},[accountId,revision,client]);
 async function load(){if(lock.current||disabled)return;const n=++seq.current;lock.current=true;setBusy(true);setError('');setChecked(false);setReference('');setWorkspace(null);
 try{const w=await client.readReactivation(accountId);if(n===seq.current){if(w.accountId!==accountId||w.revision!==revision)throw Error('Dossier gewijzigd. Vernieuw de lijst.');setWorkspace(w);}}catch(e){if(n===seq.current)setError(e instanceof Error?e.message:'Heractivatie niet beschikbaar');}finally{lock.current=false;if(n===seq.current)setBusy(false);}}
 const proof=workspace?.bewijs;
 async function activate(){if(!proof||workspace?.revision!==revision||!checked||!reference.trim()||!emailVerified||disabled||busy||done||lock.current)return;
 const n=++seq.current;lock.current=true;setBusy(true);setError('');
 try{const result=await client.reactivate({actie:'heractiveren',accountId,expectedRevision:revision,registratiebewijs:proof.registratiebewijs,akkoordbewijs:proof.akkoordbewijs,relatieId:proof.relatieId,contactpersoonId:proof.contactpersoonId,partij:proof.partij,ongewijzigdGecontroleerd:true,referentie:reference.trim()});if(n===seq.current){setDone(true);setWorkspace(null);onReactivated?.(result);}}catch(e){if(n===seq.current){setError(e instanceof Error?e.message:'Heractivatie niet bevestigd');setWorkspace(null);setChecked(false);}}finally{lock.current=false;if(n===seq.current)setBusy(false);}}
 return <section aria-label="Account heractiveren" className="rounded-md border p-3 space-y-3 min-w-0">
 <h3 className="font-medium">Toegang herstellen</h3>
 {done?<p role="status">Account opnieuw goedgekeurd. Oorspronkelijk akkoord behouden. Vernieuw het dossier.</p>:<>
 <p className="text-sm">Herstel alleen de toegang van dezelfde gecontroleerde contractspartij en vertegenwoordiger. Een heractivatie is geen nieuw NDA-akkoord.</p>
 <Button variant="outline" disabled={busy||disabled} onClick={()=>void load()}>{busy?'Verwerken…':'Bestaand akkoord controleren'}</Button>
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 {workspace&&!proof&&<p role="status" className="text-sm">Geen herbruikbaar actueel akkoord. Toegang blijft opgeschort. Gebruik zo nodig de afzonderlijke herbeoordeling voor nieuwe registratiegegevens of voorwaarden.</p>}
 {proof&&<><dl className="text-sm break-words grid gap-1"><dt>Contractspartij</dt><dd>{proof.partij.naam}</dd><dt>Vestigingsadres</dt><dd>{proof.partij.adres}</dd><dt>Land en registratienummer</dt><dd>{proof.partij.land} · {proof.partij.registratienummer}</dd><dt>Vertegenwoordiger</dt><dd>{proof.partij.vertegenwoordiger}</dd><dt>Oorspronkelijk akkoord</dt><dd>{new Date(proof.datum).toLocaleString('nl-NL')}</dd></dl>
 <p className="text-xs text-muted-foreground break-all">Akkoordbewijs: {proof.akkoordbewijs}</p>
 <fieldset disabled={busy||disabled||!emailVerified} className="space-y-2"><legend className="text-sm font-medium">Hernieuwde controle</legend>
 <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/>Ik heb vastgesteld dat contractspartij, vertegenwoordiger, bevoegdheid en CRM-koppeling ongewijzigd zijn en de reden voor opschorting is weggenomen.</label>
 <label className="block text-sm">Controle-/bewijsreferentie<input className="block w-full border rounded-md p-2 bg-background" maxLength={500} value={reference} onChange={e=>setReference(e.target.value)}/></label>
 <Button disabled={!checked||!reference.trim()||busy||disabled||!emailVerified} onClick={()=>void activate()}>Toegang heractiveren</Button>
 </fieldset></>}
 </>}
 </section>;
}
