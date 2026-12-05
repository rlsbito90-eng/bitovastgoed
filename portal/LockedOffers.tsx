import {useEffect,useRef,useState} from 'react';
import VersionedObjectAgreement,{type ObjectTermsRequest} from './VersionedObjectAgreement';
import AgreementConfirmation from './AgreementConfirmation';
import type {AgreementClient,LockedPage} from './agreementContract';
export default function LockedOffers({client,onUnlocked,versioned}:{client:AgreementClient;onUnlocked:()=>void;versioned?:ObjectTermsRequest}){
 const [page,setPage]=useState<LockedPage|null>(null);const [error,setError]=useState(false);const [busy,setBusy]=useState(true);const [selected,setSelected]=useState<LockedPage['items'][number]|null>(null);const seq=useRef(0);
 async function load(cursor:string|null){const n=++seq.current;setBusy(true);setError(false);setSelected(null);try{const p=await client.locked(cursor);if(n===seq.current)setPage(p);}catch{if(n===seq.current){setPage(null);setError(true);}}finally{if(n===seq.current)setBusy(false);}}
 useEffect(()=>{void load(null);return()=>{seq.current++;};},[client]);
 if(error)return <p role="alert">Afgeschermd aanbod niet beschikbaar.</p>;
 if(busy&&!page)return <p role="status">Afgeschermd aanbod controleren…</p>;
 if(!page?.items.length)return null;
 return <section className="panel" aria-label="Afgeschermd aanbod"><h3>Proposities met geheimhoudingsvoorwaarden</h3>
 {page.items.map((item,i)=><div key={item.id}><p>Vertrouwelijke propositie {i+1}</p><button className="secondary" disabled={busy} onClick={()=>setSelected(item)}>Bekijk NDA</button></div>)}
 {page.nextCursor&&<button className="secondary" disabled={busy} onClick={()=>void load(page.nextCursor)}>Meer afgeschermd aanbod</button>}
 {selected&&(versioned?<VersionedObjectAgreement key={selected.id+':'+selected.revision} request={versioned} id={selected.id} revision={selected.revision} kind="object_nda" onConfirmed={()=>{void load(null);onUnlocked();}}/>:<AgreementConfirmation key={selected.id+':'+selected.revision} client={client} id={selected.id} revision={selected.revision} kind="nda" onConfirmed={()=>{void load(null);onUnlocked();}}/>)}
 </section>;
}
