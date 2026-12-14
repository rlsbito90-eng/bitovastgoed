import {useEffect,useRef,useState} from 'react';
import {intakeFileList,type IntakeFileList} from '../../../portal/sellerIntakeFiles';
import {IntakeFilesList} from '../../../portal/SellerIntakeFiles';
import type {SellerAdminCommand} from '@/lib/portal/sellerAdminReviewContract';
export default function SellerIntakeFileReview({intakeId,send}:{intakeId:string;send:(cmd:SellerAdminCommand,signal?:AbortSignal)=>Promise<unknown>}){
 const [data,setData]=useState<IntakeFileList|null>(null),[busy,setBusy]=useState(false),[failed,setFailed]=useState(false);
 const active=useRef<AbortController|null>(null);
 useEffect(()=>()=>active.current?.abort(),[]);
 async function load(){active.current?.abort();const c=new AbortController();active.current=c;setBusy(true);setFailed(false);setData(null);try{const p=intakeFileList.parse(await send({actie:'aanmelding_bestanden',intakeId},c.signal));if(!c.signal.aborted)setData(p)}catch{if(!c.signal.aborted)setFailed(true)}finally{if(!c.signal.aborted)setBusy(false)}}
 return <section className="sd-intake-files" aria-label="Aangeleverde documenten"><h4>Aangeleverde documenten</h4><p>Vertrouwelijke inzendingen. Inhoud blijft gesloten totdat een onafhankelijke bestandscontrole is aangesloten en geslaagd. Geen automatische publicatie of overname in het objectdossier.</p><button type="button" className="secondary" disabled={busy} onClick={()=>void load()}>Documentoverzicht laden</button>{failed&&<p role="alert">Documentoverzicht niet beschikbaar.</p>}<IntakeFilesList files={data}/></section>
}
