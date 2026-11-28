import {useEffect,useRef,useState} from 'react';
import type {BeslotenPropositie} from '../src/lib/portal/server/aanbodWorkflow';

export interface AanbodPage {items:BeslotenPropositie[];nextCursor:string|null}
const eur=(n:number|null)=>n===null?'Prijs op aanvraag':new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR',maximumFractionDigits:0}).format(n);
/** External view receives only curated server DTOs. No CRM client, cache or storage. */
export default function AanbodOverzicht({load,detail}:{load:(cursor:string|null)=>Promise<AanbodPage>;detail:(id:string)=>Promise<BeslotenPropositie|null>}){
 const [items,setItems]=useState<BeslotenPropositie[]>([]);
 const [cursor,setCursor]=useState<string|null>(null);
 const [busy,setBusy]=useState(true);
 const [error,setError]=useState(false);
 const [selected,setSelected]=useState<BeslotenPropositie|null>(null);
 const [detailBusy,setDetailBusy]=useState(false);
 const [detailError,setDetailError]=useState(false);
 const [query,setQuery]=useState('');
 const seq=useRef(0);
 const detailSeq=useRef(0);
 useEffect(()=>{
  let active=true;const current=++seq.current;setBusy(true);setItems([]);setCursor(null);setError(false);setSelected(null);setDetailError(false);detailSeq.current++;
  void load(null).then(p=>{if(active&&current===seq.current){setItems(p.items);setCursor(p.nextCursor);}}).catch(()=>{if(active&&current===seq.current)setError(true);}).finally(()=>{if(active&&current===seq.current)setBusy(false);});
  return()=>{active=false;seq.current++;detailSeq.current++;};
 },[load]);
 async function meer(){
  if(busy||!cursor)return;const current=++seq.current;setBusy(true);setError(false);
  try{const p=await load(cursor);if(current===seq.current){setItems(old=>[...new Map([...old,...p.items].map(i=>[i.id,i])).values()]);setCursor(p.nextCursor);}}
  catch{if(current===seq.current){setItems([]);setCursor(null);setSelected(null);setError(true);}}
  finally{if(current===seq.current)setBusy(false);}
 }
 async function open(id:string){
  const current=++detailSeq.current;setSelected(null);setDetailError(false);setDetailBusy(true);
  try{const row=await detail(id);if(current===detailSeq.current){if(row)setSelected(row);else{setItems(old=>old.filter(i=>i.id!==id));setDetailError(true);}}}
  catch{if(current===detailSeq.current){setItems([]);setCursor(null);setDetailError(true);setError(true);}}
  finally{if(current===detailSeq.current)setDetailBusy(false);}
 }
 const filtered=items.filter(i=>[i.titel,i.regio,i.vastgoedtype,i.strategie].some(v=>v?.toLowerCase().includes(query.toLowerCase())));
 return <section className="aanbod" aria-label="Besloten investeringsaanbod"><header><p className="eyebrow">BESLOTEN AANBOD</p><h2>Investeringsmogelijkheden</h2><p>Bekijk het aanbod waarvoor je toegang hebt.</p></header>
  <label htmlFor="aanbod-zoek">Zoeken in geladen aanbod</label><input id="aanbod-zoek" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Regio, vastgoedtype of strategie"/>
  {error&&<p role="alert">Het aanbod kan momenteel niet worden gecontroleerd. Vernieuw de pagina.</p>}
  {busy&&!items.length&&<p role="status">Aanbod laden…</p>}
  {!busy&&!error&&!filtered.length&&<p>Geen passend aanbod in deze selectie.</p>}
  {!error&&<div className="aanbod-grid">{filtered.map(i=><article key={i.id} className="panel"><p className="eyebrow">{i.vastgoedtype} · {i.regio}</p><h3>{i.titel}</h3><strong>{eur(i.vraagprijs)}</strong>{i.oppervlakte!==null&&<p>{i.oppervlakte} m²</p>}<button className="secondary" onClick={()=>void open(i.id)}>Bekijk propositie: {i.titel}</button></article>)}</div>}
  {cursor&&!error&&<button className="secondary" disabled={busy} onClick={()=>void meer()}>Meer aanbod laden</button>}
  {detailBusy&&<p role="status">Propositie controleren…</p>}
  {detailError&&<p role="alert">Deze propositie is niet beschikbaar.</p>}
  {selected&&!error&&<article className="panel" aria-label="Propositiedetail"><button className="secondary" onClick={()=>{detailSeq.current++;setSelected(null);}}>Detail sluiten</button><h2>{selected.titel}</h2><p>{selected.regio} · {selected.vastgoedtype}</p><strong>{eur(selected.vraagprijs)}</strong><p style={{whiteSpace:'pre-wrap'}}>{selected.samenvatting}</p>{selected.jaarhuur!==null&&<p>Jaarhuur: {eur(selected.jaarhuur)}</p>}{selected.oppervlakte!==null&&<p>Oppervlakte: {selected.oppervlakte} m²</p>}{selected.verhuursituatie&&<p>Verhuur: {selected.verhuursituatie}</p>}{selected.strategie&&<p>Strategie: {selected.strategie}</p>}</article>}
 </section>;
}
