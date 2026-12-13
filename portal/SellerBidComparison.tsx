import type {SellerBid} from './sellerDashboardContract';
import {conditionKind} from './buyerConditions';
import {conditionLabels,conditionCharacter} from './sellerConditionPresentation';
const money=(n:number)=>new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR',maximumFractionDigits:0}).format(n);
const date=(v:string|null|undefined)=>v?v.split('-').reverse().join('-'):'Niet gespecificeerd';
const conditions={geen:'Geen',ja:'Ja',onbekend:'Onbekend',nader_te_bepalen:'Nader te bepalen'};
const outcomes={open:'Openstaand',vervuld:'Vervuld',vervallen:'Vervallen / afstand gedaan',niet_voldaan:'Niet voldaan'};
const statuses={ontvangen:'Ontvangen',in_behandeling:'In behandeling',tegenvoorstel_gedaan:'Tegenvoorstel gedaan',aangepast_bod_gevraagd:'Aangepast bod gevraagd',geaccepteerd:'Geaccepteerd',afgewezen:'Afgewezen',ingetrokken:'Ingetrokken',verlopen:'Verlopen'};
export function deadlinePassed(b:SellerBid,now=new Date()){
 const d=b.details;if(!d?.geldigTot)return false;
 const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
 const p=(t:string)=>parts.find(x=>x.type===t)?.value??'';
 const today=p('year')+'-'+p('month')+'-'+p('day'),time=p('hour')+':'+p('minute');
 return today>d.geldigTot||(today===d.geldigTot&&!!d.geldigTotTijd&&time>=d.geldigTotTijd);
}
export function comparableBid(b:SellerBid,now=new Date()){return ['indicatief','formeel','definitief'].includes(b.status)&&!deadlinePassed(b,now)}
export function bidFacts(b:SellerBid){
 const d=b.details;
 return [['Bodkarakter',d?d.karakter==='formeel'?'Formeel':'Indicatief':b.status==='definitief'?'Definitief (gedeeld)':b.status==='indicatief'?'Indicatief':'Niet gespecificeerd'],
 ['Processtatus',d?statuses[d.processtatus]:'Niet gespecificeerd'],
 ['Bieddatum',date(d?.bieddatum)],
 ['Geldig tot',d?.geldigTot?date(d.geldigTot)+(d.geldigTotTijd?' · '+d.geldigTotTijd+' uur (NL)':' · tijd niet opgegeven'):'Niet gespecificeerd'],
 ['Financieringsvoorbehoud',d?.financiering?conditions[d.financiering]:'Niet gespecificeerd'],
 ['Due diligence-voorbehoud',d?.dd?conditions[d.dd]:'Niet gespecificeerd'],
 ['Gewenste levering',date(d?.levering)],['Prijsconditie',d?.prijsconditie??'Niet gespecificeerd'],...(d?.waarborgsom?[['Waarborgsom',[d.waarborgsom.bedrag!==null?money(d.waarborgsom.bedrag):null,d.waarborgsom.percentage!==null?d.waarborgsom.percentage.toLocaleString('nl-NL')+'%':null].filter(Boolean).join(' · ')||'Niet gespecificeerd']]:[])];
}
export function AdditionalConditions({bid}:{bid:SellerBid}){
 const c=bid.details?.aanvullendeVoorwaarden;
 return <div className="sd-extra-conditions"><h5>Aanvullende voorwaarden</h5>{c==null?<p>Niet vastgesteld of niet gedeeld.</p>:c.length===0?<p>Geen aanvullende gestructureerde voorwaarden vastgelegd.</p>:<ul>{c.map((v,i)=><li key={i}><strong>{conditionLabels[v.type]}</strong><span>{v.juridischKarakter?conditionKind(v):conditionCharacter[v.karakter]}{v.deadline?' · Uiterlijk '+date(v.deadline):''}</span>{v.toelichting&&<p>{v.toelichting}</p>}{bid.status==='geaccepteerd'&&<span>Afhandeling: {v.afhandeling?outcomes[v.afhandeling]:'Niet vastgesteld'}</span>}</li>)}</ul>}</div>
}
export default function SellerBidComparison({bids}:{bids:SellerBid[]}){
 if(!bids.some(b=>b.details))return null;
 return <section className="sd-bid-compare" aria-label="Biedingen vergelijken"><h4>Biedingen vergelijken</h4><p>Beoordeel naast de koopsom ook de voorwaarden en levering. Een formeel bod is niet automatisch onvoorwaardelijk.</p><div className="sd-bid-cards">{bids.map(b=><article key={b.referentie} className="sd-bid-card"><header><span>{b.referentie}</span><strong>{money(b.bedrag)}</strong>{deadlinePassed(b)&&comparableBid({...b,details:b.details?{...b.details,geldigTot:null,geldigTotTijd:null}:undefined})&&<small>Opgegeven termijn verstreken</small>}</header><dl>{bidFacts(b).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><AdditionalConditions bid={b}/></article>)}</div><p>Dit is de laatst vrijgegeven stand. Aanvullende voorwaarden kunnen van toepassing zijn; bespreek de volledige bieding met je adviseur.</p></section>
}
