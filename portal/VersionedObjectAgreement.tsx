import {useEffect,useRef,useState} from 'react';
import type {ObjectTermsCommand,ObjectTermsResponse} from './versionedTermsContract';
export type ObjectTermsRequest=(cmd:ObjectTermsCommand)=>Promise<ObjectTermsResponse>;
export default function VersionedObjectAgreement({request,id,revision,kind,onConfirmed}:{request:ObjectTermsRequest;id:string;revision:number;kind:'object_nda'|'buyer_fee';onConfirmed:()=>void}){
 const [terms,setTerms]=useState<ObjectTermsResponse|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState(false),[authority,setAuthority]=useState(false),[consent,setConsent]=useState(false),[refresh,setRefresh]=useState(0);
 const seq=useRef(0),lock=useRef(false);
 useEffect(()=>{const n=++seq.current;setTerms(null);setBusy(true);setError(false);setAuthority(false);setConsent(false);void request({actie:'lezen',id,revision,soort:kind}).then(v=>{if(n===seq.current){if(v.id!==id||v.revision!==revision||v.soort!==kind)throw Error('Onjuiste voorwaarden');setTerms(v);}}).catch(()=>{if(n===seq.current)setError(true);}).finally(()=>{if(n===seq.current)setBusy(false);});return()=>{seq.current++;};},[request,id,revision,kind,refresh]);
 async function accept(){
  if(!terms||terms.status!=='akkoord_verplicht'||!authority||!consent||busy||lock.current)return;
  const n=++seq.current;lock.current=true;setBusy(true);setError(false);
  try{const v=await request({actie:'bevestigen',id,revision,soort:kind,versie:terms.versie,hash:terms.hash,bevoegd:true,akkoord:true});
   if(v.status!=='geaccepteerd'||v.id!==id||v.revision!==revision||v.soort!==kind||v.versie!==terms.versie||v.hash!==terms.hash)throw Error('Onjuist akkoordbewijs');
   if(n===seq.current){setTerms(v);onConfirmed();}
  }catch{if(n===seq.current){setTerms(null);setAuthority(false);setConsent(false);setError(true);}}
  finally{lock.current=false;if(n===seq.current)setBusy(false);}
 }
 if(busy&&!terms)return <p role="status">Voorwaarden controleren…</p>;
 if(error)return <section className="panel"><p role="alert">Actuele voorwaarden konden niet worden bevestigd.</p><button className="secondary" onClick={()=>setRefresh(n=>n+1)}>Opnieuw controleren</button></section>;
 if(!terms)return null;
 if(terms.status==='niet_verplicht')return kind==='buyer_fee'?<p>Geen koperfee voor deze propositie.</p>:null;
 const name=kind==='object_nda'?'Aanvullende geheimhoudingsovereenkomst':'Koperfee-overeenkomst';
 return <section className="panel" aria-label={name}><h3>{name}</h3>{terms.nummer&&<p>Versie {terms.nummer}</p>}{kind==='buyer_fee'&&terms.percentageBp!==undefined&&<p><strong>{(terms.percentageBp/100).toLocaleString('nl-NL')}% excl. btw</strong> · grondslag conform volledige overeenkomst</p>}{kind==='buyer_fee'&&<p>Geen koopverplichting door dit akkoord. De volledige vergoedingsovereenkomst bepaalt de betalingsverplichting.</p>}
 {terms.status==='geaccepteerd'?<><p role="status">Akkoord geregistreerd.</p><details><summary>Bekijk geaccepteerde voorwaarden</summary><div style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{terms.tekst}</div></details></>:<>
 <article tabIndex={0} aria-label="Volledige voorwaarden" style={{maxHeight:'45vh',overflowY:'auto',whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{terms.tekst}</article>
 <label><input type="checkbox" checked={authority} disabled={busy} onChange={e=>setAuthority(e.target.checked)}/> Ik verklaar bevoegd te zijn namens de contractspartij.</label>
 <label><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/> Ik heb de volledige overeenkomst gelezen en ga hiermee akkoord.</label>
 <button className="primary" disabled={busy||!authority||!consent} onClick={()=>void accept()}>{busy?'Verwerken…':kind==='object_nda'?'Aanvullende NDA bevestigen':'Koperfee bevestigen'}</button></>}
 </section>;
}
