import {useEffect,useRef,useState,type ReactNode} from 'react';
import type {PlatformTermsCommand,PlatformTermsResponse} from './versionedTermsContract';
type Props={request:(cmd:PlatformTermsCommand)=>Promise<PlatformTermsResponse>;children:ReactNode;download?:(versie:string,hash:string)=>Promise<void>};
export default function PlatformAgreementGate({request,children,download}:Props){
 const [terms,setTerms]=useState<PlatformTermsResponse|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState(false),[authority,setAuthority]=useState(false),[consent,setConsent]=useState(false),[reload,setReload]=useState(0);
 const [pdfBusy,setPdfBusy]=useState(false),[pdfError,setPdfError]=useState(false);
 const seq=useRef(0),locked=useRef(false);
 useEffect(()=>{
  const n=++seq.current;setTerms(null);setBusy(true);setError(false);setAuthority(false);setConsent(false);
  void request({actie:'lezen'}).then(t=>{if(n===seq.current)setTerms(t);}).catch(()=>{if(n===seq.current)setError(true);}).finally(()=>{if(n===seq.current)setBusy(false);});
  return()=>{seq.current++;};
 },[request,reload]);
 async function exportPdf(){if(!terms||!download||pdfBusy)return;setPdfBusy(true);setPdfError(false);try{await download(terms.versie,terms.hash);}catch{setPdfError(true);}finally{setPdfBusy(false);}}
 async function accept(){
  if(!terms||terms.status!=='akkoord_verplicht'||!authority||!consent||busy||locked.current)return;
  const n=++seq.current;locked.current=true;setBusy(true);setError(false);
  try{
   const result=await request({actie:'bevestigen',versie:terms.versie,hash:terms.hash,bevoegd:true,akkoord:true});
   if(result.status!=='geaccepteerd'||result.versie!==terms.versie||result.hash!==terms.hash)throw Error('Akkoord niet bevestigd');
   if(n===seq.current)setTerms(result);
  }catch{if(n===seq.current){setTerms(null);setError(true);setAuthority(false);setConsent(false);}}
  finally{locked.current=false;if(n===seq.current)setBusy(false);}
 }
 if(terms?.status==='geaccepteerd'&&!busy&&!error)return <>{children}</>;
 return <section className="panel" aria-label="Algemene geheimhoudingsovereenkomst">
  <h2>Algemene geheimhoudingsovereenkomst</h2>
  {busy&&!terms?<p role="status">Geheimhoudingsvoorwaarden controleren…</p>:error?<><p role="alert">De voorwaarden of je akkoord konden niet worden bevestigd. Er wordt geen aanbod vrijgegeven.</p><button className="secondary" onClick={()=>setReload(n=>n+1)}>Opnieuw controleren</button></>:terms?.status==='akkoord_verplicht'?<>
   <p>Lees de volledige overeenkomst voordat je akkoord geeft. Dit akkoord houdt geen aankoop- of betalingsverplichting in.</p>
   {terms.nummer&&<p>Versie {terms.nummer}</p>}
   {download&&<button className="secondary" disabled={pdfBusy||busy} onClick={()=>void exportPdf()}>{pdfBusy?'PDF laden…':'Volledige overeenkomst downloaden (PDF)'}</button>}{pdfError&&<p role="alert">PDF niet beschikbaar. Controleer de actuele voorwaarden.</p>}
   <article tabIndex={0} aria-label="Volledige geheimhoudingsovereenkomst" style={{maxHeight:'45vh',overflowY:'auto',whiteSpace:'pre-wrap',overflowWrap:'anywhere',border:'1px solid currentColor',padding:'1rem',borderRadius:6,margin:'1rem 0'}}>{terms.tekst}</article>
   <label style={{display:'flex',alignItems:'flex-start',gap:8,marginBottom:12}}><input type="checkbox" checked={authority} disabled={busy} onChange={e=>setAuthority(e.target.checked)}/>Ik verklaar bevoegd te zijn deze overeenkomst namens de Ontvanger aan te gaan.</label>
   <label style={{display:'flex',alignItems:'flex-start',gap:8,marginBottom:12}}><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/>Ik heb kennisgenomen van de volledige geheimhoudingsovereenkomst en ga hiermee akkoord.</label>
   <button className="primary" disabled={!authority||!consent||busy} onClick={()=>void accept()}>{busy?'Akkoord registreren…':'Akkoord bevestigen en doorgaan'}</button>
  </>:<p>Geen geldige voorwaarden beschikbaar.</p>}
 </section>;
}
