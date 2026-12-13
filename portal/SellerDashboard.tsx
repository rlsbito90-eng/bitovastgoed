import {useEffect,useState} from 'react';
import {sellerDashboard,type SellerDashboardData} from './sellerDashboardContract';
import './seller-dashboard.css';
const euro=(n:number|null)=>n===null?'Op aanvraag':new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR',maximumFractionDigits:0}).format(n);
const labels={in_voorbereiding:'In voorbereiding',gepubliceerd:'Gepubliceerd',in_onderhandeling:'In onderhandeling',afgerond:'Afgerond'};
type Load=(signal:AbortSignal)=>Promise<unknown>;
// Mount only in an explicitly authorized seller session. No live caller exists yet.
// The server must authenticate and scope every request independently.
export default function SellerDashboard({load,sessionKey}:{load:Load;sessionKey:string}){
 const [result,setResult]=useState<{key:string;source:Load;data:SellerDashboardData}|null>(null),[failed,setFailed]=useState(false),[selected,setSelected]=useState<string|null>(null),[refresh,setRefresh]=useState(0);
 useEffect(()=>{const ctrl=new AbortController();setResult(null);setFailed(false);setSelected(null);
 void Promise.resolve().then(()=>load(ctrl.signal)).then(raw=>{const data=sellerDashboard.parse(raw);if(!ctrl.signal.aborted)setResult({key:sessionKey,source:load,data})}).catch(()=>{if(!ctrl.signal.aborted)setFailed(true)});
 return()=>ctrl.abort()},[load,sessionKey,refresh]);
 const items=result?.key===sessionKey&&result.source===load?result.data.items:null;
 const detail=items?.find(i=>i.id===selected);
 return <section className="seller-dashboard" aria-label="Verkopersdashboard"><header><p className="eyebrow">JOUW BESLOTEN VERKOOPOMGEVING</p><h1>{detail?'Verkoopdossier':'Mijn verkooptrajecten'}</h1><p>Bekijk uitsluitend de dossiers die voor jou zijn vrijgegeven.</p></header>
 {!items?<div className="panel">{failed?<><p role="alert">Dossiers kunnen niet worden gecontroleerd. Er wordt geen informatie getoond.</p><button className="secondary" onClick={()=>setRefresh(n=>n+1)}>Opnieuw controleren</button></>:<p role="status">Toegang en dossiers controleren…</p>}</div>:detail?<><button className="secondary seller-back" onClick={()=>setSelected(null)}>Terug naar mijn objecten</button><article className="panel"><p className="eyebrow">{detail.regio}</p><h2>{detail.titel}</h2><p>{labels[detail.status]} · {euro(detail.vraagprijs)}</p><h3>Verkoopvoortgang</h3><div className="seller-kpis"><div>Interesse<strong>{detail.interesse}</strong></div><div>Bezichtigingen<strong>{detail.bezichtigingen}</strong></div><div>Biedingen<strong>{detail.biedingen.length}</strong></div></div><h3>Vrijgegeven biedingen</h3>{detail.biedingen.length?detail.biedingen.map(b=><div className="seller-line" key={b.referentie}><span>{b.referentie} · {b.status}</span><strong>{euro(b.bedrag)}</strong></div>):<p>Geen vrijgegeven biedingen.</p>}<h3>Documentstatus</h3>{detail.documenten.length?detail.documenten.map((d,i)=><div className="seller-line" key={i}><span>{d.titel}</span><span>{d.status.replaceAll('_',' ')}</span></div>):<p>Geen vrijgegeven documentstatus.</p>}</article></>:<><div className="seller-kpis"><div>Objecten<strong>{items.length}</strong></div><div>Interesse<strong>{items.reduce((n,i)=>n+i.interesse,0)}</strong></div><div>Biedingen<strong>{items.reduce((n,i)=>n+i.biedingen.length,0)}</strong></div></div>{items.length?<div className="seller-grid">{items.map(i=><article className="panel" key={i.id}><p className="eyebrow">{i.regio}</p><h2>{i.titel}</h2><p>{labels[i.status]}</p><strong>{euro(i.vraagprijs)}</strong><button className="primary" onClick={()=>setSelected(i.id)}>Bekijk verkoopdossier: {i.titel}</button></article>)}</div>:<p>Er zijn geen dossiers voor jou vrijgegeven.</p>}</>}
 </section>
}
