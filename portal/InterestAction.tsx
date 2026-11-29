import {useEffect,useRef,useState} from 'react';
import type {AgreementClient} from './agreementContract';
export default function InterestAction({client,id,revision}:{client:AgreementClient;id:string;revision:number}){
 const [receipt,setReceipt]=useState<string|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState(false),[checked,setChecked]=useState(false);
 const running=useRef(false),seq=useRef(0);
 async function check(){const n=++seq.current;setReceipt(null);setChecked(false);setBusy(true);setError(false);try{if(!client.interestStatus)throw Error('Unavailable');const r=await client.interestStatus(id,revision);if(n===seq.current){setReceipt(r.bewijs);setChecked(true);}}catch{if(n===seq.current)setError(true);}finally{if(n===seq.current)setBusy(false);}}
 useEffect(()=>{void check();return()=>{seq.current++;};},[client,id,revision]);
 async function submit(){if(!checked||busy||running.current||receipt||!client.interest)return;running.current=true;const n=++seq.current;setBusy(true);setError(false);try{const r=await client.interest(id,revision);if(n===seq.current){if(!r.bewijs)throw Error('No receipt');setReceipt(r.bewijs);}}catch{if(n===seq.current){setError(true);setChecked(false);}}finally{running.current=false;if(n===seq.current)setBusy(false);}}
 return <section className="panel" aria-label="Interesse tonen"><h3>Interesse in deze propositie?</h3><p>Laat vrijblijvend weten dat je interesse hebt. Dit is geen bod, feebevestiging of aankoopverplichting.</p>
 {receipt?<p role="status">Je interesse is geregistreerd. Referentie: {receipt}</p>:<button className="primary" disabled={busy||!checked} onClick={()=>void submit()}>{busy?'Verwerken…':'Interesse tonen'}</button>}
 {error&&<><p role="alert">Je interesse kon niet worden gecontroleerd of bevestigd.</p><button className="secondary" disabled={busy} onClick={()=>void check()}>Opnieuw controleren</button></>}
 </section>;
}
