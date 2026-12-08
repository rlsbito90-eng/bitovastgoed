import {useEffect,useMemo,useRef,useState} from 'react';
import {maakMandaatLinkClient,type SellerResponse} from './mandateLinkContract';
export default function SellerMandate({token}:{token:string}){
 const client=useMemo(()=>maakMandaatLinkClient(token),[token]);
 const [result,setResult]=useState<SellerResponse|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState(false),[name,setName]=useState(''),[authority,setAuthority]=useState(false),[agreed,setAgreed]=useState(false);
 const active=useRef<AbortController|null>(null);
 async function load(){active.current?.abort();const c=new AbortController();active.current=c;setBusy(true);setError(false);setResult(null);try{const r=await client({actie:'lezen'},c.signal);if(!c.signal.aborted)setResult(r);}catch{if(!c.signal.aborted)setError(true);}finally{if(!c.signal.aborted)setBusy(false);}}
 useEffect(()=>{void load();return()=>active.current?.abort();},[client]);
 async function accept(){if(busy||!authority||!agreed||name.trim().length<2||result?.status!=='open')return;setBusy(true);setError(false);try{setResult(await client({actie:'bevestigen',hash:result.hash,naam:name.trim(),bevoegd:true,akkoord:true}));}catch{setResult(null);setError(true);}finally{setBusy(false);}}
 const v=result?.status==='open'?result.voorwaarden:null;
 return <div className="portal"><header className="brand"><span className="wordmark">BITO CONNECT</span><span>Verkopersakkoord</span></header><main className="shell shell-seller"><section className="panel seller-document"><p className="eyebrow">DIGITAAL VERKOPERSAKKOORD</p><h1>Exclusief publicatie- en samenwerkingsmandaat</h1>
 {busy&&!result&&<p role="status">Mandaat controleren…</p>}{error&&<><p role="alert">De link of bevestiging is niet beschikbaar. Neem contact met ons op als dit blijft voorkomen.</p><button className="secondary" onClick={()=>void load()}>Opnieuw controleren</button></>}
 {result?.status==='ontvangen'&&<div className="seller-receipt" role="status"><h2>Akkoord ontvangen</h2><p>Wij controleren de bevoegdheid en je akkoord voordat we publiceren.</p><p style={{overflowWrap:'anywhere'}}>Ontvangstreferentie: {result.bewijs}</p></div>}
 {v&&result?.status==='open'&&<><div className="seller-summary"><h2>{v.object}</h2><p>Contractspartij: {v.partij} · Contactpersoon: {v.contact}</p><p>{v.vorm==='publicatie'?'Publicatie-exclusiviteit':'Volledige verkoopexclusiviteit'} · {v.dagen} dagen {v.startwijze==='handmatig'?'vanaf '+v.startdatum+' (00:00 Nederlandse tijd)':v.startwijze==='akkoord'?'vanaf digitaal akkoord':'vanaf eerste publicatie'} · {v.nawerkingMaanden} maanden nawerking</p><p>{v.uiterlijkPubliceren?'Uiterlijke publicatiedatum: '+v.uiterlijkPubliceren:'Geen harde publicatiedeadline afgesproken.'}</p><p>Doelgroep: {v.niveau} · Locatie: {v.locatie} · Foto's: {v.media.fotos?'ja':'nee'} · Documenten: {v.media.documenten?'ja':'nee'}</p></div>
 <div className="seller-terms"><h3>Voorwaarden</h3><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{v.tekst}</p><h3>Uitzonderingen</h3><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{v.uitzonderingen||'Geen opgegeven uitzonderingen'}</p></div>
 <label className="seller-name-label" htmlFor="seller-name">Volledige naam</label><input id="seller-name" value={name} maxLength={160} disabled={busy} onChange={e=>setName(e.target.value)}/>
 <label className="seller-check"><input type="checkbox" checked={authority} disabled={busy} onChange={e=>setAuthority(e.target.checked)}/> Ik ben bevoegd om namens de genoemde contractspartij akkoord te geven.</label>
 <label className="seller-check"><input type="checkbox" checked={agreed} disabled={busy} onChange={e=>setAgreed(e.target.checked)}/> Ik ga akkoord met de hierboven weergegeven voorwaarden en uitzonderingen.</label>
 <button className="primary" disabled={busy||!authority||!agreed||name.trim().length<2} onClick={()=>void accept()}>Akkoord bevestigen</button><p><small>Er wordt geen investeerdersaccount aangemaakt. Dit akkoord leidt niet automatisch tot publicatie.</small></p></>}
 </section></main><footer>Bito Connect · Een initiatief van Bito Vastgoed</footer></div>;
}
