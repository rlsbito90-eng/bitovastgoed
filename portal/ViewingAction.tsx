import {useEffect,useRef,useState} from 'react';
import type {AgreementClient,ViewingResponse} from './agreementContract';
export default function ViewingAction({client,id,revision,feeRefresh}:{client:AgreementClient;id:string;revision:number;feeRefresh:number}){
 const [result,setResult]=useState<ViewingResponse|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState(false),[note,setNote]=useState('');
 const seq=useRef(0),running=useRef(false);
 async function check(){const n=++seq.current;setResult(null);setBusy(true);setError(false);try{if(!client.viewingStatus)throw Error('Unavailable');const r=await client.viewingStatus(id,revision);if(n===seq.current)setResult(r);}catch{if(n===seq.current)setError(true);}finally{if(n===seq.current)setBusy(false);}}
 useEffect(()=>{void check();return()=>{seq.current++;};},[client,id,revision,feeRefresh]);
 async function submit(){if(busy||running.current||result?.status!=='toegestaan'||result.bewijs||!client.viewing)return;running.current=true;const n=++seq.current;setBusy(true);setError(false);try{const r=await client.viewing(id,revision,note);if(n===seq.current)setResult(r);}catch{if(n===seq.current){setResult(null);setError(true);}}finally{running.current=false;if(n===seq.current)setBusy(false);}}
 return <section className="panel" aria-label="Bezichtiging aanvragen"><h3>Bezichtiging aanvragen</h3><p>Geef aan dat je het object wilt bezichtigen. Wij stemmen een afspraak met je af; dit is nog geen bevestigde afspraak.</p>
 {result?.bewijs?<p role="status">Aanvraag ontvangen. Referentie: {result.bewijs}</p>:result?.status==='fee_verplicht'?<p role="status">Bevestig eerst de feevoorwaarden bij deze propositie.</p>:result?.status==='toegestaan'?<><label htmlFor="viewing-preference">Voorkeursmomenten (optioneel)</label><textarea id="viewing-preference" rows={3} maxLength={300} value={note} disabled={busy} onChange={e=>setNote(e.target.value)} placeholder="Bijvoorbeeld: maandagmiddag of donderdagvoormiddag"/><button className="primary" disabled={busy} onClick={()=>void submit()}>{busy?'Verwerken…':'Bezichtiging aanvragen'}</button></>:busy?<p role="status">Beschikbaarheid controleren…</p>:null}
 {error&&<><p role="alert">De aanvraag kon niet worden gecontroleerd of bevestigd.</p><button className="secondary" disabled={busy} onClick={()=>void check()}>Opnieuw controleren</button></>}
 </section>;
}
