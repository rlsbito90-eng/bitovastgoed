import {useEffect,useRef,useState} from 'react';
import {receiptTitles,type ReceiptPage,type ReceiptRow} from './receiptContract';
export default function MyAgreements({load,download}:{load:(cursor:string|null)=>Promise<ReceiptPage>;download?:(proof:string)=>Promise<void>}){
 const [items,setItems]=useState<ReceiptRow[]>([]),[cursor,setCursor]=useState<string|null>(null),[selected,setSelected]=useState(''),[busy,setBusy]=useState(true),[error,setError]=useState(false);
 const [pdfBusy,setPdfBusy]=useState(false),[pdfError,setPdfError]=useState(false);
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
 return <section className="panel connect-agreements" aria-label="Mijn overeenkomsten">
  <h2>Mijn overeenkomsten</h2><p>Historische akkoordbewijzen. Een eerder akkoord geeft niet automatisch actuele toegang tot een propositie.</p>
  {error&&<><p role="alert">Overeenkomsten konden niet worden geladen.</p><button className="secondary" disabled={busy} onClick={()=>void read(null)}>Opnieuw proberen</button></>}
  {!busy&&!error&&!items.length&&<p>Nog geen geregistreerde akkoorden.</p>}
  <div className="connect-agreement-list">{items.map(i=><button key={i.bewijs} className="secondary connect-agreement-row" type="button" aria-pressed={selected===i.bewijs} onClick={()=>setSelected(i.bewijs)}><span><strong>{receiptTitles[i.soort]}</strong><small>{new Date(i.datum).toLocaleDateString('nl-NL')}</small></span><span className="connect-agreement-state">{i.ingetrokken?'Ingetrokken':'Geregistreerd'}</span></button>)}</div>
  {proof&&<article className="connect-agreement-proof" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',marginTop:16}}><h3>{receiptTitles[proof.soort]}</h3><p>Voorwaardenversie {proof.versie} · {new Date(proof.datum).toLocaleString('nl-NL')}</p><p>Ontvanger: {proof.partij??'Niet historisch vastgelegd'}<br/>Vertegenwoordiger: {proof.contact??'Niet historisch vastgelegd'}</p><p>Bewijsnummer: {proof.bewijs}</p>{download&&proof.partij&&proof.contact&&<button className="secondary" disabled={pdfBusy} onClick={()=>void exportPdf(proof.bewijs)}>{pdfBusy?'PDF laden…':'Akkoordbewijs downloaden'}</button>}{pdfError&&<p role="alert">PDF niet beschikbaar.</p>}<div className="connect-agreement-text">{proof.tekst}</div></article>}
  {cursor&&<button className="secondary" disabled={busy} onClick={()=>void read(cursor)}>Meer overeenkomsten</button>}
  {busy&&<p role="status">Overeenkomsten laden…</p>}
 </section>;
}
