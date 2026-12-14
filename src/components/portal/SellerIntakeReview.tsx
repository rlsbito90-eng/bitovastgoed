import {useEffect,useRef,useState} from 'react';
import {adminIntakes,intakeTypeLabels} from '../../../portal/sellerIntakeContract';
import {sellerAdminResult,type SellerAdminCommand} from '@/lib/portal/sellerAdminReviewContract';
import './seller-inbox-review.css';
type Send=(cmd:SellerAdminCommand,signal?:AbortSignal)=>Promise<unknown>;
type Row=ReturnType<typeof adminIntakes.parse>['items'][number];
export default function SellerIntakeReview({send}:{send:Send}){
 const [page,setPage]=useState<ReturnType<typeof adminIntakes.parse>|null>(null),[selected,setSelected]=useState<string|null>(null),[contact,setContact]=useState(''),[target,setTarget]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const active=useRef<AbortController|null>(null),running=useRef(false);
 useEffect(()=>()=>active.current?.abort(),[]);
 const row=page?.items.find(i=>i.id===selected),party=row?.relaties.find(r=>r.contactId===contact);
 function choose(r:Row){setSelected(r.id);setContact(r.relaties.length===1?r.relaties[0].contactId:'');setTarget(r.objecten.length===0?'new':'');setConfirmed(false);setNotice('')}
 async function run(cmd:SellerAdminCommand={actie:'aanmeldingen'}){
  if(running.current)return;running.current=true;const c=new AbortController();active.current=c;setBusy(true);setError('');setNotice('');
  try{if(cmd.actie!=='aanmeldingen'){sellerAdminResult.parse(await send(cmd,c.signal));if(c.signal.aborted)return;setNotice(cmd.actie==='aanmelding_afwijzen'?'Aanmelding afgewezen.':'Aanmelding verwerkt in het CRM. Geen publicatie of dossiertoegang verleend.');setSelected(null);setConfirmed(false)}
  const data=adminIntakes.parse(await send({actie:'aanmeldingen'},c.signal));if(!c.signal.aborted)setPage(data)
  }catch{if(!c.signal.aborted){setPage(null);setSelected(null);setError('Resultaat niet bevestigd. Laad de actuele aanmeldingen opnieuw.')}}finally{running.current=false;if(!c.signal.aborted)setBusy(false)}
 }
 return <section className="seller-inbox-review" aria-label="Objectaanmeldingen beheer"><header><div><p className="sd-kicker">ACQUISITIE</p><h2>Vastgoedaanmeldingen</h2><p>Beoordeel nieuwe proposities en herken bestaande dossiers.</p></div><button type="button" className="secondary" disabled={busy} onClick={()=>void run()}>{page?'Aanmeldingen vernieuwen':'Aanmeldingen laden'}</button></header>
 {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}{busy&&<p role="status">Aanmeldingen verwerken…</p>}
 {page&&<><p>{page.items.filter(i=>i.status==='ontvangen').length} te beoordelen in deze selectie{page.meer?' · maximaal 50 weergegeven':''}</p><div className="sib-list">{page.items.length?page.items.map(i=><article key={i.id} className="sib-row"><div><strong>{i.gegevens.titel}</strong><p>{i.gegevens.adres} · {i.gegevens.plaats}</p><p>{i.status==='ontvangen'?(i.objecten.length?'Mogelijk bestaand object':i.relaties.length?'CRM-relatie gevonden':'Nieuwe relatie beoordelen'):i.status==='verwerkt'?'Verwerkt':'Afgewezen'}</p></div><div><button type="button" className="secondary" disabled={busy} onClick={()=>choose(i)}>Aanmelding bekijken<span className="sr-only"> {i.gegevens.titel}</span></button></div></article>):<p>Geen aanmeldingen.</p>}</div></>}
 {row&&<section aria-label="Aanmelding beoordelen" className="sd-intake-confirm"><h3>{row.gegevens.titel}</h3><p>{row.email} · opgegeven rol: {row.gegevens.rol}</p><p>{row.gegevens.adres}, {row.gegevens.postcode} {row.gegevens.plaats}</p><p>{intakeTypeLabels[row.gegevens.type]} · {row.gegevens.verhuur}</p><p>Vraagprijs: {row.gegevens.vraagprijs?.toLocaleString('nl-NL')??'Niet opgegeven'} · Jaarhuur: {row.gegevens.jaarhuur?.toLocaleString('nl-NL')??'Niet opgegeven'} · Oppervlakte: {row.gegevens.oppervlakte??'Niet opgegeven'} m²</p><p>Portefeuille: {row.gegevens.portefeuille?'ja':'nee'} · Transformatiepotentie: {row.gegevens.transformatie?'ja':'nee'}</p><p className="sd-intake-text">{row.gegevens.toelichting}</p>
 {row.status==='ontvangen'?<><p>De informatie is door de aanvrager opgegeven en nog niet geverifieerd. Een CRM-koppeling geeft geen verkoopbevoegdheid of toegang.</p>
 {row.meerMatches&&<p>Er zijn meer mogelijke koppelingen. Beoordeel eerst handmatig in het CRM.</p>}
 <label>CRM-contactpersoon<select value={contact} disabled={busy} onChange={e=>{setContact(e.target.value);setConfirmed(false)}}><option value="">Selecteer contactpersoon</option>{row.relaties.map(r=><option key={r.contactId} value={r.contactId}>{r.relatie} · {r.contact}</option>)}</select></label>
 {!row.relaties.length&&<p>Geen bestaande contactpersoon op dit e-mailadres. Maak of controleer de relatie in het CRM en vernieuw de aanmeldingen.</p>}
 <label>Objectverwerking<select value={target} disabled={busy} onChange={e=>{setTarget(e.target.value);setConfirmed(false)}}><option value="">Kies verwerking</option>{!row.objecten.length&&<option value="new">Nieuw vertrouwelijk CRM-object (Te beoordelen)</option>}{row.objecten.map(o=><option key={o.id} value={o.id} disabled={o.archief}>{o.titel}{o.archief?' (archief — handmatige controle)':' (bestaand object koppelen)'}</option>)}</select></label>
 <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>Ik heb relatie, locatie, gegevens en de gekozen verwerking gecontroleerd.</label>
 <button type="button" className="sd-primary" disabled={busy||!party||!target||!confirmed||row.meerMatches} onClick={()=>{if(party)void run({actie:'aanmelding_verwerken',intakeId:row.id,subject:row.subject,relatieId:party.relatieId,contactId:party.contactId,objectId:target==='new'?null:target,gecontroleerd:true})}}>Aanmelding verwerken</button><button type="button" className="secondary" disabled={busy||!confirmed} onClick={()=>void run({actie:'aanmelding_afwijzen',intakeId:row.id})}>Aanmelding afwijzen</button></>:<p>Beoordeling afgerond.</p>}
 <button type="button" className="secondary" disabled={busy} onClick={()=>setSelected(null)}>Details sluiten</button></section>}
 </section>
}
