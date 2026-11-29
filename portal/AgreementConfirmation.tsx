import {useEffect,useRef,useState} from 'react';
import type {AgreementClient,TermsResponse} from './agreementContract';
export default function AgreementConfirmation({client,id,revision,kind,onConfirmed}:{client:AgreementClient;id:string;revision:number;kind:'nda'|'fee';onConfirmed:()=>void}){
 const [terms,setTerms]=useState<TermsResponse|null>(null);const [loading,setLoading]=useState(true);const [error,setError]=useState(false);const [agree,setAgree]=useState(false);const [authority,setAuthority]=useState(false);const [receipt,setReceipt]=useState<string|null>(null);const busy=useRef(false);const active=useRef(false);const [saving,setSaving]=useState(false);
 useEffect(()=>{active.current=true;let current=true;setTerms(null);setLoading(true);setError(false);setAgree(false);setAuthority(false);setReceipt(null);void client.terms(id,revision,kind).then(t=>{if(current)setTerms(t);}).catch(()=>{if(current)setError(true);}).finally(()=>{if(current)setLoading(false);});return()=>{active.current=false;current=false;};},[client,id,revision,kind]);
 async function confirm(){if(!terms?.voorwaarden||!agree||!authority||busy.current||receipt)return;busy.current=true;setSaving(true);setError(false);try{const r=await client.accept(terms);if(active.current){setReceipt(r.bewijs);onConfirmed();}}catch{if(active.current){setAgree(false);setAuthority(false);setError(true);}}finally{busy.current=false;if(active.current)setSaving(false);}}
 if(loading)return <p role="status">Voorwaarden controleren…</p>;
 if(error&&!terms)return <p role="alert">Voorwaarden niet beschikbaar.</p>;
 if(!terms?.voorwaarden)return null;
 const v=terms.voorwaarden;
 return <section className="panel" aria-label={kind==='nda'?'Geheimhouding':'Feebevestiging'}>
 <h3>{kind==='nda'?'Geheimhoudingsvoorwaarden':'Commerciële vergoeding'}</h3><p>Contractspartij: {v.partij} · Contactpersoon: {v.contact}</p><p>Publicatieversie {revision}</p>
 <div style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{v.tekst}</div>
 {receipt?<p role="status">Bevestiging geregistreerd. Referentie: {receipt}</p>:<>
 <label><input type="checkbox" checked={agree} disabled={saving} onChange={e=>setAgree(e.target.checked)}/> Ik heb de volledige voorwaarden gelezen en ga hiermee akkoord.</label>
 <label><input type="checkbox" checked={authority} disabled={saving} onChange={e=>setAuthority(e.target.checked)}/> Ik ben bevoegd deze voorwaarden namens de genoemde contractspartij te bevestigen.</label>
 <button className="primary" disabled={!agree||!authority||saving} onClick={()=>void confirm()}>{saving?'Verwerken…':kind==='nda'?'NDA bevestigen':'Fee bevestigen'}</button></>}
 {error&&<p role="alert">Bevestiging niet verwerkt. Controleer de actuele voorwaarden.</p>}
 </section>;
}
