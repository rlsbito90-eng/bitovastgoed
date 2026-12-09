import PilotLegalDocuments from './PilotLegalDocuments';
import {legalDocumentReferences,matchesPilotOnboarding,pilotOnboardingResponse,type PilotOnboardingCommand,type PilotOnboardingResponse,type PilotLegalDocuments as Documents} from './pilotLegalContract';
import {useEffect,useRef,useState} from 'react';
import {onboardingParty,type OnboardingParty,type OnboardingCommand,type OnboardingResponse} from './onboardingContract';
const empty=():OnboardingParty=>({naam:'',adres:'',land:'',registratienummer:'',vertegenwoordiger:''});
const correctionLabels={partijgegevens:'contractspartijgegevens',vertegenwoordiger:'vertegenwoordiger',bevoegdheid:'vertegenwoordigingsbevoegdheid',overig:'registratiegegevens'} as const;
const labels:Record<keyof OnboardingParty,string>={naam:'Officiële naam contractspartij',adres:'Vestigingsadres (inclusief postcode en plaats)',land:'Land van registratie',registratienummer:'KvK- of buitenlands registratienummer',vertegenwoordiger:'Volledige naam vertegenwoordiger'};
export default function RegistrationNda({request,download,pilotLegal}:{request:(c:OnboardingCommand)=>Promise<OnboardingResponse>;download:(versie:string,hash:string)=>Promise<void>;pilotLegal?:{documents:Documents;request:(c:PilotOnboardingCommand)=>Promise<PilotOnboardingResponse>}}){
 const [value,setValue]=useState<OnboardingResponse|null>(null),[party,setParty]=useState(empty),[authority,setAuthority]=useState(false),[agree,setAgree]=useState(false),[busy,setBusy]=useState(true),[error,setError]=useState(false),[pdfBusy,setPdfBusy]=useState(false),[pdfError,setPdfError]=useState(false),[reload,setReload]=useState(0);
 const seq=useRef(0),locked=useRef(false);
 const [termsAccepted,setTermsAccepted]=useState(false),[legalProof,setLegalProof]=useState<string|null>(null);
 async function execute(c:OnboardingCommand,accepted:boolean){
  if(!pilotLegal)return {nda:await request(c),legal:null};
  if(c.actie==='bevestigen'&&!accepted)throw Error('Gebruiksvoorwaarden vereist');
  const cmd:PilotOnboardingCommand=c.actie==='lezen'?c:{actie:'bevestigen',nda:c,legal:{...legalDocumentReferences(pilotLegal.documents),termsAccepted:true}};
  const result=pilotOnboardingResponse.parse(await pilotLegal.request(cmd));
  if(!matchesPilotOnboarding(cmd,result,pilotLegal.documents))throw Error('Onjuist juridisch bewijs');
  return result;
 }
 useEffect(()=>{const n=++seq.current;setValue(null);setBusy(true);setError(false);setAuthority(false);setAgree(false);setTermsAccepted(false);setLegalProof(null);void execute({actie:'lezen'},false).then(({nda:v,legal})=>{if(n===seq.current){setLegalProof(legal?.bewijs??null);setValue(v);if(v.status==='registratieakkoord')setParty(v.partij);else if(v.correctieReden)setParty(empty());}}).catch(()=>{if(n===seq.current)setError(true);}).finally(()=>{if(n===seq.current)setBusy(false);});return()=>{seq.current++;};},[request,pilotLegal,reload]);
 async function accept(){
  const p=onboardingParty.safeParse(party);if(!p.success||!value||value.status!=='akkoord_verplicht'||!authority||!agree||(pilotLegal&&!termsAccepted)||busy||locked.current)return;
  const n=++seq.current;locked.current=true;setBusy(true);setError(false);
  try{const {nda:v,legal}=await execute({actie:'bevestigen',versie:value.versie,hash:value.hash,accountRevision:value.accountRevision,partij:p.data,bevoegd:true,akkoord:true},termsAccepted);
   if(v.status!=='registratieakkoord'||v.versie!==value.versie||v.hash!==value.hash||v.accountRevision!==value.accountRevision||v.toegang!==false||JSON.stringify(v.partij)!==JSON.stringify(p.data))throw Error('Onjuist registratiebewijs');
   if(n===seq.current){setValue(v);setLegalProof(legal?.bewijs??null);}
  }catch{if(n===seq.current){setValue(null);setError(true);setAuthority(false);setAgree(false);setTermsAccepted(false);setLegalProof(null);}}finally{locked.current=false;if(n===seq.current)setBusy(false);}
 }
 async function pdf(){if(!value||pdfBusy)return;setPdfBusy(true);setPdfError(false);try{await download(value.versie,value.hash);}catch{setPdfError(true);}finally{setPdfBusy(false);}}
 return <section className="panel" aria-label="Registratie en geheimhouding"><h2>Registratie voltooien</h2>
 {busy&&!value?<p role="status">Overeenkomst controleren…</p>:error?<><p role="alert">Je registratieakkoord kon niet worden bevestigd. Er is geen toegang verleend.</p><button className="secondary" onClick={()=>setReload(n=>n+1)}>Opnieuw controleren</button></>:value?.status==='registratieakkoord'?<>
 <p role="status">Je registratieakkoord is ontvangen. Je opgegeven gegevens en bevoegdheid moeten nog intern worden gecontroleerd. Je hebt nog geen toegang tot vastgoedaanbod.</p><p>Algemene geheimhoudingsovereenkomst · versie {value.nummer}</p><p>Bewijsnummer: {value.bewijs}</p>{pilotLegal&&legalProof&&<p>Bewijs gebruiksvoorwaarden: {legalProof}</p>}<p>Contractspartij: {value.partij.naam}<br/>Vertegenwoordiger: {value.partij.vertegenwoordiger}</p><p>Klopt er iets niet? Neem contact op. Een bestaand akkoord wordt niet overschreven.</p></>:value?<>
 {value.correctieReden&&<p role="status">Je registratie is ter correctie teruggegeven. Controleer je {correctionLabels[value.correctieReden]} en aanvaard de overeenkomst opnieuw. Je eerdere akkoord blijft bewaard.</p>}
 <p>Vul de officiële contractspartijgegevens in en lees de volledige algemene geheimhoudingsovereenkomst. Aanvaarding is geen koop- of betalingsverplichting.</p>
 {(Object.keys(labels) as (keyof OnboardingParty)[]).map(k=><label key={k} style={{display:'block',marginBottom:10}}>{labels[k]}<input type="text" value={party[k]} maxLength={k==='adres'?300:k==='land'||k==='registratienummer'?100:200} disabled={busy} onChange={e=>{setParty(p=>({...p,[k]:e.target.value}));setAuthority(false);setAgree(false);setTermsAccepted(false);}}/></label>)}
 {pilotLegal&&<PilotLegalDocuments documents={pilotLegal.documents} accepted={termsAccepted} onAccept={setTermsAccepted} disabled={busy}/>}
 <h3>Algemene geheimhoudingsovereenkomst · versie {value.nummer}</h3>
 <button className="secondary" disabled={busy||pdfBusy} onClick={()=>void pdf()}>{pdfBusy?'PDF laden…':'Volledige overeenkomst downloaden (PDF)'}</button>{pdfError&&<p role="alert">PDF niet beschikbaar.</p>}
 <article tabIndex={0} aria-label="Volledige geheimhoudingsovereenkomst" style={{maxHeight:'45vh',overflowY:'auto',whiteSpace:'pre-wrap',overflowWrap:'anywhere',border:'1px solid currentColor',padding:'1rem',margin:'1rem 0'}}>{value.tekst}</article>
 <label style={{display:'flex',gap:8,alignItems:'flex-start',marginBottom:12}}><input type="checkbox" checked={authority} disabled={busy} onChange={e=>setAuthority(e.target.checked)}/>Ik verklaar bevoegd te zijn namens de opgegeven contractspartij.</label>
 <label style={{display:'flex',gap:8,alignItems:'flex-start',marginBottom:12}}><input type="checkbox" checked={agree} disabled={busy} onChange={e=>setAgree(e.target.checked)}/>Ik heb de volledige geheimhoudingsovereenkomst gelezen en ga akkoord.</label>
 <button className="primary" disabled={busy||!authority||!agree||(!!pilotLegal&&!termsAccepted)||!onboardingParty.safeParse(party).success} onClick={()=>void accept()}>{busy?'Registreren…':'Registratieakkoord bevestigen'}</button>
 </>:null}
 </section>;
}
