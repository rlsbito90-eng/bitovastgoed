import {useEffect,useRef,useState} from 'react';
import {progressLabels,type ActivityKind,type ActivityPage} from './activityContract';
import {dateLabel} from './viewingMoments';
import {euro} from './presentatie';
import {BuyerConditionSummary} from './BuyerConditionEditor';
const kinds={interesse:'Interesse',bezichtiging:'Bezichtigingsaanvraag',bod:'Bieding'} as const;
const reserves={geen:'Geen',ja:'Ja',nader_te_bepalen:'Nader te bepalen'} as const;
const costs={kk:'k.k.',von:'v.o.n.',nader:'Nader overeen te komen'} as const;
const timestamp=(d:string)=>new Intl.DateTimeFormat('nl-NL',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Amsterdam'}).format(new Date(d));
export default function MijnActiviteiten({load}:{load:(cursor:string|null,type:ActivityKind|null)=>Promise<ActivityPage>}){
 const [filter,setFilter]=useState<ActivityKind|null>(null),[page,setPage]=useState<ActivityPage|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState(false),[expanded,setExpanded]=useState<string|null>(null);
 const seq=useRef(0);
 async function refresh(cursor:string|null){const n=++seq.current;setBusy(true);setPage(null);setExpanded(null);setError(false);try{const p=await load(cursor,filter);if(n===seq.current)setPage(p);}catch{if(n===seq.current)setError(true);}finally{if(n===seq.current)setBusy(false);}}
 useEffect(()=>{void refresh(null);return()=>{seq.current++;};},[load,filter]);
 return <section className="aanbod connect-activities" aria-label="Mijn activiteiten"><header><p className="eyebrow">PERSOONLIJK OVERZICHT</p><h2>Mijn activiteiten</h2><p>Bekijk je eigen ontvangen reacties en voorstellen. Alleen door ons gedeelde voortgang wordt getoond.</p></header>
 <div className="connect-activity-toolbar"><div><label htmlFor="activity-type">Activiteit</label><select id="activity-type" value={filter??''} onChange={e=>setFilter((e.target.value||null) as ActivityKind|null)}><option value="">Alle activiteiten</option><option value="interesse">Interesse</option><option value="bezichtiging">Bezichtigingen</option><option value="bod">Biedingen</option></select></div>
 <button className="secondary" disabled={busy} onClick={()=>void refresh(null)}>Vernieuwen</button></div>
 {busy&&<p role="status">Activiteiten controleren…</p>}{error&&<p role="alert">Activiteiten niet beschikbaar. Controleer je sessie en probeer opnieuw.</p>}
 {!busy&&!error&&page&&!page.items.length&&<p>Je hebt nog geen activiteiten in deze selectie.</p>}
 {page?.items.map(i=><article key={i.referentie} className="panel connect-activity-card" data-kind={i.type}><p className="connect-activity-meta"><span>{kinds[i.type]}</span><span className="connect-activity-state" data-progress={i.status}>{progressLabels[i.status]}</span></p><h3>{i.titel??'Eerdere propositie · details niet beschikbaar'}</h3><p className="connect-activity-date">{timestamp(i.datum)}</p>{i.bod&&<strong className="connect-activity-amount">{euro(i.bod.bedrag)} · {costs[i.bod.kosten]}</strong>}{i.type==='bezichtiging'&&<p>{i.momenten.length} voorkeursmoment(en) · geen bevestigde afspraak</p>}
 {i.bijgewerkt&&<small>Voortgang gedeeld op {timestamp(i.bijgewerkt)}</small>}
 <button className="secondary" aria-expanded={expanded===i.referentie} onClick={()=>setExpanded(old=>old===i.referentie?null:i.referentie)}>{expanded===i.referentie?'Details sluiten':'Bekijk registratie'}</button>
 {expanded===i.referentie&&<div className="connect-activity-detail"><p style={{overflowWrap:'anywhere'}}>Ontvangstreferentie: {i.referentie}</p><p>Publicatieversie {i.revision}</p>{!i.publicatieId&&<p>Je oorspronkelijke inzending blijft zichtbaar; objectgegevens en voortgang zijn niet beschikbaar.</p>}
 {i.momenten.length>0&&<ul>{i.momenten.map(m=><li key={m.datum+m.tijd}>{dateLabel(m.datum)} · {m.tijd} uur</li>)}</ul>}{i.voorkeur&&<p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{i.voorkeur}</p>}
 {i.bod&&<><p>Karakter: {i.bod.karakter}</p><p>Financiering: {reserves[i.bod.financiering]} · Due diligence: {reserves[i.bod.dd]}</p><p>Geldig t/m {dateLabel(i.bod.geldigTot)}</p>{i.bod.levering&&<p>Gewenste levering: {dateLabel(i.bod.levering)}</p>}<BuyerConditionSummary value={i.bod.extraVoorwaarden}/>{i.bod.voorwaarden&&<p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{i.bod.voorwaarden}</p>}<small>Dit is je oorspronkelijke voorstel, geen bevestiging van aanvaarding of actuele onderhandelingspositie.</small></>}
 </div>}</article>)}
 {page?.nextCursor&&<button className="secondary" disabled={busy} onClick={()=>void refresh(page.nextCursor)}>Oudere activiteiten</button>}
 </section>;
}
