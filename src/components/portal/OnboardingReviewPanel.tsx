import {useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import type {maakOnboardingReviewClient,OnboardingReviewWorkspace,OnboardingApproval,OnboardingCorrection,OnboardingCorrectionCommand} from '@/lib/portal/onboardingReviewClient';
type Client=Pick<ReturnType<typeof maakOnboardingReviewClient>,'read'|'approve'> & Partial<Pick<ReturnType<typeof maakOnboardingReviewClient>,'correct'>>;
export default function OnboardingReviewPanel({client,accountId,revision,contact,emailVerified,onApproved,onCorrected,disabled}:{client:Client;accountId:string;revision:number;contact:{relatieId:string;contactpersoonId:string;label:string}|undefined;emailVerified:boolean;onApproved?:(r:OnboardingApproval)=>void;onCorrected?:(r:OnboardingCorrection)=>void;disabled:boolean}){
 const [workspace,setWorkspace]=useState<OnboardingReviewWorkspace|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[party,setParty]=useState(false),[authority,setAuthority]=useState(false),[reference,setReference]=useState(''),[done,setDone]=useState(false),[corrected,setCorrected]=useState(false),[showCorrection,setShowCorrection]=useState(false),[reason,setReason]=useState<OnboardingCorrectionCommand['reden']>('partijgegevens'),[correctionReference,setCorrectionReference]=useState(''),[replaceConfirmed,setReplaceConfirmed]=useState(false);
 const seq=useRef(0),locked=useRef(false);
 useEffect(()=>{seq.current++;setWorkspace(null);setBusy(false);setError('');setDone(false);setCorrected(false);setShowCorrection(false);setCorrectionReference('');setParty(false);setAuthority(false);setReference('');setReplaceConfirmed(false);return()=>{seq.current++;};},[accountId,revision,client]);
 useEffect(()=>{setParty(false);setAuthority(false);setReference('');setReplaceConfirmed(false);},[contact?.relatieId,contact?.contactpersoonId]);
 async function load(){if(locked.current)return;const n=++seq.current;locked.current=true;setBusy(true);setError('');setShowCorrection(false);setCorrectionReference('');setParty(false);setAuthority(false);setReference('');setReplaceConfirmed(false);
  try{const w=await client.read(accountId);if(n===seq.current){if(w.revision!==revision)throw Error('Dossier gewijzigd. Vernieuw de lijst.');setWorkspace(w);}}catch(e){if(n===seq.current){setWorkspace(null);setError(e instanceof Error?e.message:'Dossier niet beschikbaar');}}finally{locked.current=false;if(n===seq.current)setBusy(false);}
 }
 const proof=workspace?.bewijs;
 const replacement=workspace?.vervanging;
 const sameScope=!!replacement&&replacement.relatieId===contact?.relatieId&&replacement.contactpersoonId===contact?.contactpersoonId;
 const replacementBlocked=sameScope&&(!replacement?.zelfdePartij||!replaceConfirmed);
 async function approve(){if(disabled||done||corrected||showCorrection||replacementBlocked||busy||locked.current||!emailVerified||!contact||!proof?.actueel||!party||!authority||!reference.trim()||workspace?.revision!==revision)return;
  const n=++seq.current;locked.current=true;setBusy(true);setError('');
  try{const result=await client.approve({actie:'goedkeuren',accountId,expectedRevision:revision,bewijs:proof.id,relatieId:contact.relatieId,contactpersoonId:contact.contactpersoonId,partij:proof.partij,bevoegdheidGecontroleerd:true,partijGecontroleerd:true,referentie:reference.trim(),...(sameScope&&replacement?{vervangAkkoordbewijs:replacement.akkoordbewijs}:{})});if(n===seq.current){setDone(true);setWorkspace(null);onApproved?.(result);}}
  catch(e){if(n===seq.current){setError(e instanceof Error?e.message:'Goedkeuring niet bevestigd');setWorkspace(null);setParty(false);setAuthority(false);setReplaceConfirmed(false);}}finally{locked.current=false;if(n===seq.current)setBusy(false);}
 }
 async function correct(){
  if(!client.correct||!proof||workspace?.revision!==revision||!correctionReference.trim()||busy||locked.current||disabled||done||corrected)return;
  const n=++seq.current;locked.current=true;setBusy(true);setError('');
  try{const result=await client.correct({actie:'correctie',accountId,expectedRevision:revision,bewijs:proof.id,reden:reason,referentie:correctionReference.trim()});if(n===seq.current){setCorrected(true);setWorkspace(null);setShowCorrection(false);onCorrected?.(result);}}
  catch(e){if(n===seq.current){setError(e instanceof Error?e.message:'Correctie niet bevestigd');setWorkspace(null);setShowCorrection(false);}}finally{locked.current=false;if(n===seq.current)setBusy(false);}
 }
 return <section className="rounded-md border p-3 space-y-3 min-w-0" aria-label="Registratieakkoord controleren">
 <h3 className="font-medium">Registratieakkoord controleren</h3>
 {corrected?<p role="status">Registratie heropend. Het oude bewijs blijft bewaard. De aanvrager moet de gegevens corrigeren en opnieuw akkoord gaan. Vernieuw het dossier.</p>:done?<p role="status">Account goedgekeurd. Het gecontroleerde NDA-akkoord is gekoppeld. Vernieuw het dossier.</p>:<>
 <Button variant="outline" size="sm" disabled={busy||disabled} onClick={()=>void load()}>{busy?'Verwerken…':'Registratiebewijs laden'}</Button>
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 {workspace&&!proof&&<p className="text-sm">Geen registratieakkoord. Goedkeuring geblokkeerd.</p>}
 {proof&&<><p className="text-sm">{proof.actueel?'Actuele NDA aanvaard':'NDA verouderd. Nieuw akkoord vereist.'}</p>
 <dl className="grid gap-1 text-sm break-words"><dt>Contractspartij</dt><dd>{proof.partij.naam}</dd><dt>Vestigingsadres</dt><dd>{proof.partij.adres}</dd><dt>Land en registratienummer</dt><dd>{proof.partij.land} · {proof.partij.registratienummer}</dd><dt>Vertegenwoordiger</dt><dd>{proof.partij.vertegenwoordiger}</dd><dt>Akkoord ontvangen</dt><dd>{new Date(proof.datum).toLocaleString('nl-NL')}</dd></dl>
 <p className="text-xs text-muted-foreground break-all">Bewijsnummer: {proof.id}</p>
 <fieldset disabled={showCorrection||busy||disabled||!proof.actueel||!contact||!emailVerified} className="space-y-2"><legend className="text-sm font-medium">Onafhankelijke interne controle</legend><p className="text-sm">Koppeling: {contact?.label??'Nog niet geselecteerd'}</p>
 <label className="flex gap-2 items-start text-sm"><input type="checkbox" checked={party} onChange={e=>setParty(e.target.checked)}/>Ik heb de juridische partijgegevens onafhankelijk gecontroleerd en bevestigd dat deze bij de gekozen CRM-relatie horen.</label>
 <label className="flex gap-2 items-start text-sm"><input type="checkbox" checked={authority} onChange={e=>setAuthority(e.target.checked)}/>Ik heb de identiteit en vertegenwoordigingsbevoegdheid gecontroleerd.</label>
 <label className="block text-sm">Controle-/bewijsreferentie<input className="block w-full border rounded-md p-2 bg-background" maxLength={500} value={reference} onChange={e=>setReference(e.target.value)}/></label>
 {sameScope&&replacement&&<div className="space-y-2 border rounded-md p-3"><p className="text-sm font-medium">Bestaand akkoordbewijs · revisie {replacement.bewijsrevisie}</p>{replacement.zelfdePartij?<label className="flex gap-2 items-start text-sm"><input type="checkbox" checked={replaceConfirmed} onChange={e=>setReplaceConfirmed(e.target.checked)}/>Ik bevestig dat het nieuwe registratieakkoord het eerdere persoonlijke bewijs vervangt. Het eerdere bewijs blijft historisch bewaard; de NDA-versie verandert niet.</label>:<p role="alert" className="text-sm">Partijgegevens gewijzigd. Afzonderlijke beoordeling van bestaande overeenkomsten vereist; vervanging is geblokkeerd.</p>}</div>}
 <Button disabled={replacementBlocked||showCorrection||!party||!authority||!reference.trim()||busy||disabled||!contact||!emailVerified||!proof.actueel} onClick={()=>void approve()}>Account goedkeuren en akkoord koppelen</Button></fieldset>
 {client.correct&&(!showCorrection?<Button variant="outline" disabled={busy||disabled} onClick={()=>{setShowCorrection(true);setParty(false);setAuthority(false);setReference('');setReplaceConfirmed(false);}}>Registratie ter correctie teruggeven</Button>:<fieldset disabled={busy||disabled} className="space-y-2 border rounded-md p-3"><legend className="text-sm font-medium">Correctie aanvragen</legend><p className="text-sm">De aanvrager moet opnieuw akkoord gaan. Het bestaande bewijs wordt niet gewijzigd. Er wordt geen e-mail automatisch verzonden.</p><label className="block text-sm">Reden<select className="block w-full border rounded-md p-2 bg-background" value={reason} onChange={e=>setReason(e.target.value as OnboardingCorrectionCommand['reden'])}><option value="partijgegevens">Partijgegevens</option><option value="vertegenwoordiger">Vertegenwoordiger</option><option value="bevoegdheid">Bevoegdheid</option><option value="overig">Overig</option></select></label><label className="block text-sm">Interne correctiereferentie<input className="block w-full border rounded-md p-2 bg-background" maxLength={500} value={correctionReference} onChange={e=>setCorrectionReference(e.target.value)}/></label><div className="flex gap-2 flex-wrap"><Button disabled={!correctionReference.trim()||busy} onClick={()=>void correct()}>Correctie bevestigen</Button><Button variant="outline" onClick={()=>setShowCorrection(false)}>Annuleren</Button></div></fieldset>)}
 </>}
 </>}
 </section>;
}
