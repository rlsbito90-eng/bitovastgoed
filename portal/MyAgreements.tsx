import RegistrationProofLinks from './RegistrationProofLinks';
import {useEffect,useRef,useState} from 'react';
import {receiptTitles,type ReceiptPage,type ReceiptRow} from './receiptContract';
const label=(i:ReceiptRow)=>i.soort==='object_nda'?'Objectgebonden geheimhoudingsovereenkomst':receiptTitles[i.soort];
const datum=(d:string)=>new Intl.DateTimeFormat('nl-NL',{dateStyle:'medium',timeZone:'Europe/Amsterdam'}).format(new Date(d));
const fee=(bps:number)=>new Intl.NumberFormat('nl-NL',{style:'percent',maximumFractionDigits:2}).format(bps/10000);
type Filter='all'|ReceiptRow['soort'];
export function groupReceipts(items:ReceiptRow[],query:string,filter:Filter){
 const q=query.trim().toLocaleLowerCase('nl-NL');
 const groups=new Map<string|null,ReceiptRow[]>();
 for(const i of [...items].sort((a,b)=>Date.parse(b.datum)-Date.parse(a.datum)||a.bewijs.localeCompare(b.bewijs))){
  if(filter!=='all'&&i.soort!==filter)continue;
  if(q&&![label(i),i.propositie?.titel,i.propositie?.regio,i.objectId].some(v=>v?.toLocaleLowerCase('nl-NL').includes(q)))continue;
  const rows=groups.get(i.objectId)??[];rows.push(i);groups.set(i.objectId,rows);
 }
 return [...groups.entries()].sort(([a],[b])=>a===null?-1:b===null?1:0);
}
export default function MyAgreements({load,download,downloadRegistration}:{load:(cursor:string|null)=>Promise<ReceiptPage>;download?:(proof:string)=>Promise<void>;downloadRegistration?:(proof:string)=>Promise<void>}){
 const [items,setItems]=useState<ReceiptRow[]>([]),[cursor,setCursor]=useState<string|null>(null),[selected,setSelected]=useState(''),[busy,setBusy]=useState(true),[error,setError]=useState(false);
 const [pdfBusy,setPdfBusy]=useState(false),[pdfError,setPdfError]=useState(false);
 const [query,setQuery]=useState(''),[filter,setFilter]=useState<Filter>('all');
 const seq=useRef(0),locked=useRef(false);
 async function read(after:string|null){
  if(locked.current)return;locked.current=true;const n=++seq.current;setBusy(true);setError(false);
  try{const page=await load(after);if(n===seq.current){setItems(old=>after?[...old,...page.items.filter(i=>!old.some(x=>x.bewijs===i.bewijs))]:page.items);setCursor(page.nextCursor);}}
  catch{if(n===seq.current){setError(true);setItems([]);setSelected('');setCursor(null);}}
  finally{locked.current=false;if(n===seq.current)setBusy(false);}
 }
 useEffect(()=>{locked.current=false;setItems([]);setSelected('');setCursor(null);void read(null);return()=>{seq.current++;};},[load]);
 async function exportPdf(proof:string){if(!download||pdfBusy)return;setPdfBusy(true);setPdfError(false);try{await download(proof);}catch{setPdfError(true);}finally{setPdfBusy(false);}}
 const proof=items.find(i=>i.bewijs===selected);
 const groups=groupReceipts(items,query,filter);
 return <section className="panel connect-agreements" aria-label="Mijn overeenkomsten">
  <h2>Mijn overeenkomsten</h2><p>Historische akkoordbewijzen. Een eerder akkoord geeft niet automatisch actuele toegang tot een propositie.</p>
  <div className="connect-receipt-filters"><div><label htmlFor="receipt-query">Zoeken in geladen overeenkomsten</label><input id="receipt-query" type="search" value={query} placeholder="Propositie, regio of overeenkomst" onChange={e=>{setQuery(e.target.value);setSelected('');}}/></div><div><label htmlFor="receipt-kind">Overeenkomsttype</label><select id="receipt-kind" value={filter} onChange={e=>{setFilter(e.target.value as Filter);setSelected('');}}><option value="all">Alle overeenkomsten</option><option value="platform_nda">Algemeen</option><option value="object_nda">Objectgebonden geheimhouding</option><option value="buyer_fee">Koperfee</option></select></div></div>
  {error&&<><p role="alert">Overeenkomsten konden niet worden geladen.</p><button className="secondary" disabled={busy} onClick={()=>void read(null)}>Opnieuw proberen</button></>}
  {!busy&&!error&&!items.length&&<p>Nog geen geregistreerde akkoorden.</p>}
  {!busy&&!error&&items.length>0&&groups.length===0&&<p>Geen passende overeenkomsten in de geladen resultaten.</p>}
  <div className="connect-agreement-list">{groups.map(([objectId,rows])=>{
   const context=rows.find(i=>i.propositie)?.propositie;
   const title=objectId===null?'Algemene overeenkomsten':context?.titel??'Historische propositie';
   return <section key={objectId??'platform'} className="connect-receipt-group" aria-label={title}>
    <h3>{title}</h3>{objectId!==null&&<p className="cp-muted">{context?context.regio:'Historische titel niet vastgelegd'} · Referentie {objectId.slice(0,8)}</p>}
    {rows.map(i=><div key={i.bewijs}>
     <button className="secondary connect-agreement-row" type="button" aria-pressed={selected===i.bewijs} onClick={()=>{setSelected(old=>old===i.bewijs?'':i.bewijs);setPdfError(false);}}>
      <span><strong>{label(i)}</strong><small>{datum(i.datum)} · Versie {i.versie}</small>{i.propositie&&context&&(i.propositie.titel!==context.titel||i.propositie.regio!==context.regio)&&<small>{i.propositie.titel} · {i.propositie.regio}</small>}{i.soort==='buyer_fee'&&i.percentageBp!==undefined&&<strong>{fee(i.percentageBp)} excl. btw</strong>}</span><span className="connect-agreement-state">{i.ingetrokken?'Ingetrokken':'Geregistreerd'}</span>
     </button>
     {proof?.bewijs===i.bewijs&&<article className="connect-agreement-proof" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',marginTop:16}}>
      <h3>{label(proof)}</h3>{proof.objectId&&<><p>Propositie: {proof.propositie?proof.propositie.titel+' · '+proof.propositie.regio:'Historische titel niet vastgelegd'}</p><p>Objectreferentie: {proof.objectId}</p>{proof.propositie&&<p>Publicatieversie {proof.propositie.revision}</p>}</>}
      <p>Voorwaardenversie {proof.versie} · {new Date(proof.datum).toLocaleString('nl-NL',{timeZone:'Europe/Amsterdam'})}</p>
      <p>Ontvanger: {proof.partij??'Niet historisch vastgelegd'}<br/>Vertegenwoordiger: {proof.contact??'Niet historisch vastgelegd'}</p><p>Bewijsnummer: {proof.bewijs}</p>
      {download&&proof.partij&&proof.contact&&<button className="secondary" disabled={pdfBusy} onClick={()=>void exportPdf(proof.bewijs)}>{pdfBusy?'PDF laden…':'Akkoordbewijs downloaden'}</button>}{pdfError&&<p role="alert">PDF niet beschikbaar.</p>}<RegistrationProofLinks key={proof.bewijs} items={proof.juridischeBewijzen} download={downloadRegistration}/><div className="connect-agreement-text">{proof.tekst}</div>
     </article>}
    </div>)}
   </section>;
  })}</div>
  {cursor&&<button className="secondary" disabled={busy} onClick={()=>void read(cursor)}>Meer overeenkomsten</button>}
  {busy&&<p role="status">Overeenkomsten laden…</p>}
 </section>;
}
