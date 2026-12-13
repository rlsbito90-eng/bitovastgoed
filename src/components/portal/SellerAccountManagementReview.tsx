import {useEffect,useRef,useState} from 'react';
import {sellerAdminState,sellerAdminCommand,sellerAdminResult,sellerSourceDirectory,type SellerSourceDirectory,type SellerAdminCommand,type SellerAdminState,type SellerReleaseProjection} from '@/lib/portal/sellerAdminReviewContract';
type Choice={id:string;label:string};
type Applicant=Choice&{relaties:readonly (Choice&{contacts:readonly Choice[]})[]};
type ReleaseChoice=Choice&{accountId:string;projectie:SellerReleaseProjection};
type Props={enabled:boolean;sessionKey:string;send:(cmd:SellerAdminCommand,signal?:AbortSignal)=>Promise<unknown>;applicants:readonly Applicant[];releaseChoices:readonly ReleaseChoice[];sourceBacked?:boolean};
// Review-only UI with injected directory and projection sources. Never mounted by production CRM.
export default function SellerAccountManagementReview(p:Props){
 return p.enabled?<Management key={p.sessionKey} {...p}/>:<p>Verkopersaccounts zijn nog niet vrijgegeven.</p>
}
function Management({send,applicants:fixtureApplicants,releaseChoices:fixtureChoices,sourceBacked=false}:Props){
 const [sources,setSources]=useState<SellerSourceDirectory|null>(null);
 const applicants=sourceBacked?sources?.applicants??[]:fixtureApplicants,releaseChoices=sourceBacked?sources?.releaseChoices??[]:fixtureChoices;
 const [state,setState]=useState<SellerAdminState|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [subject,setSubject]=useState(''),[relation,setRelation]=useState(''),[contact,setContact]=useState(''),[confirmed,setConfirmed]=useState(false);
 const [account,setAccount]=useState(''),[object,setObject]=useState(''),[releaseConfirmed,setReleaseConfirmed]=useState(false);
 const [updateTarget,setUpdateTarget]=useState<{accountId:string;releaseId:string}|null>(null),[updateTitle,setUpdateTitle]=useState(''),[updateText,setUpdateText]=useState(''),[updateConfirmed,setUpdateConfirmed]=useState(false);
 const [pending,setPending]=useState<SellerAdminCommand|null>(null);
 const active=useRef<AbortController|null>(null);const inFlight=useRef(false);
 useEffect(()=>()=>active.current?.abort(),[]);
 const applicant=applicants.find(x=>x.id===subject),party=applicant?.relaties.find(x=>x.id===relation),selected=state?.accounts.find(x=>x.id===account&&x.status==='approved'),projection=releaseChoices.find(x=>x.id===object&&x.accountId===selected?.id);
 async function execute(command:SellerAdminCommand){
  if(inFlight.current)return;inFlight.current=true;const ctrl=new AbortController();active.current=ctrl;setBusy(true);setError('');setNotice('');setPending(null);
  try{
   if(command.actie!=='lezen'){sellerAdminResult.parse(await send(sellerAdminCommand.parse(command),ctrl.signal));if(ctrl.signal.aborted)return;setNotice('Wijziging bevestigd in de reviewomgeving.');setConfirmed(false);setReleaseConfirmed(false);setUpdateTarget(null);setUpdateTitle('');setUpdateText('');setUpdateConfirmed(false)}
   const next=sellerAdminState.parse(await send({actie:'lezen'},ctrl.signal));
   const nextSources=sourceBacked?sellerSourceDirectory.parse(await send({actie:'bronnen'},ctrl.signal)):null;
   if(!ctrl.signal.aborted){setState(next);setSources(nextSources);if(sourceBacked){setSubject('');setRelation('');setContact('');setAccount('');setObject('');setConfirmed(false);setReleaseConfirmed(false)}}
  }catch{if(!ctrl.signal.aborted){setState(null);setSources(null);setError('Resultaat niet bevestigd. Laad de actuele stand opnieuw voordat je verdergaat.')}}finally{inFlight.current=false;if(!ctrl.signal.aborted)setBusy(false)}
 }
 return <section aria-label="Verkopersaccounts review" className="space-y-4 rounded-xl border p-4">
 <h2 className="text-xl font-semibold">Verkopersaccounts</h2><p>Afzonderlijke reviewomgeving. Geen echte gebruikers, publicaties of vrijgave van het platform.</p>
 <button type="button" disabled={busy} onClick={()=>void execute({actie:'lezen'})}>Verkopersaccounts laden</button>
 {busy&&<p role="status">Bezig…</p>}{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {state&&<>
 <section aria-label="Verkoper goedkeuren" className="space-y-2 border rounded p-3"><h3>Verkoper goedkeuren</h3>
 <label>Geverifieerde aanvrager<select disabled={busy} value={subject} onChange={e=>{const next=applicants.find(x=>x.id===e.target.value);const unique=next?.relaties.length===1?next.relaties[0]:null;setSubject(e.target.value);setRelation(unique?.id??'');setContact(unique?.contacts.length===1?unique.contacts[0].id:'');setConfirmed(false)}}><option value="">Selecteer aanvrager</option>{applicants.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
 <label>CRM-relatie<select disabled={busy||!applicant} value={relation} onChange={e=>{const next=applicant?.relaties.find(x=>x.id===e.target.value);setRelation(e.target.value);setContact(next?.contacts.length===1?next.contacts[0].id:'');setConfirmed(false)}}><option value="">Selecteer relatie</option>{applicant?.relaties.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
 <label>Contactpersoon<select disabled={busy||!party} value={contact} onChange={e=>{setContact(e.target.value);setConfirmed(false)}}><option value="">Selecteer contactpersoon</option>{party?.contacts.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
 {applicant&&party&&party.contacts.some(c=>c.id===contact)&&<p className="text-sm">CRM-koppelvoorstel: {party.label} · {party.contacts.find(c=>c.id===contact)?.label}. Controleer of deze persoon bevoegd is.</p>}
 <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>Bevoegdheid gecontroleerd</label>
 <button type="button" disabled={busy||!applicant||!party||!party.contacts.some(c=>c.id===contact)||!confirmed} onClick={()=>void execute({actie:'goedkeuren',subject,relatieId:relation,contactId:contact,bevoegdheidGecontroleerd:true})}>Account goedkeuren</button></section>
 <section aria-label="Verkoopdossier vrijgeven" className="space-y-2 border rounded p-3"><h3>Verkoopdossier vrijgeven</h3>
 <label>Verkopersaccount<select disabled={busy} value={account} onChange={e=>{setAccount(e.target.value);setObject('');setReleaseConfirmed(false)}}><option value="">Selecteer account</option>{state.accounts.filter(a=>a.status==='approved').map(a=><option value={a.id} key={a.id}>{a.email}</option>)}</select></label>
 <label>Verkoopdossier<select disabled={busy||!selected} value={object} onChange={e=>{setObject(e.target.value);setReleaseConfirmed(false)}}><option value="">Selecteer dossier</option>{releaseChoices.filter(x=>x.accountId===selected?.id&&!selected?.releases.some(r=>r.objectId===x.id&&r.actief)).map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
 {projection&&<div aria-label="Vrijgavevoorbeeld"><strong>{projection.projectie.titel}</strong><p>{projection.projectie.regio} · {projection.projectie.status}</p><p>Vraagprijs: {projection.projectie.vraagprijs??'Niet bekend'}</p><p>Interesse: {projection.projectie.interesse} · Bezichtigingen: {projection.projectie.bezichtigingen}</p><ul>{projection.projectie.biedingen.map(b=><li key={b.referentie}>{b.referentie}: {b.bedrag} ({b.status})</li>)}{projection.projectie.documenten.map((d,i)=><li key={i}>{d.titel} ({d.status})</li>)}</ul></div>}
 <label><input type="checkbox" checked={releaseConfirmed} disabled={busy||!projection} onChange={e=>setReleaseConfirmed(e.target.checked)}/>Ik heb exact deze dossierinformatie gecontroleerd</label>
 <button type="button" disabled={busy||!selected||!projection||!releaseConfirmed||!!selected.releases.find(r=>r.objectId===object&&r.actief)} onClick={()=>{if(selected&&projection)setPending({actie:'vrijgeven',accountId:selected.id,objectId:projection.id,expectedRevision:selected.revision,projectie:projection.projectie,gecontroleerd:true})}}>Dossier vrijgeven</button></section>
 <section aria-label="Bestaande verkopersaccounts"><h3>Accounts en dossierrechten</h3>{state.accounts.map(a=><article key={a.id} className="border rounded p-3"><strong>{a.email}</strong><p>{a.status==='approved'?'Goedgekeurd':a.status==='suspended'?'Opgeschort':'Ingetrokken'} · revisie {a.revision}</p>{a.status==='approved'&&<><button type="button" disabled={busy} onClick={()=>setPending({actie:'opschorten',accountId:a.id,expectedRevision:a.revision})}>Account opschorten</button><button type="button" disabled={busy} onClick={()=>setPending({actie:'account_intrekken',accountId:a.id,expectedRevision:a.revision})}>Account intrekken</button></>}{a.releases.map(r=><div key={r.id}><p>{r.titel} · {r.actief?'Vrijgegeven':'Niet actief'}</p>{r.actief&&<><button type="button" disabled={busy} onClick={()=>{setUpdateTarget({accountId:a.id,releaseId:r.id});setUpdateTitle('');setUpdateText('');setUpdateConfirmed(false)}}>Verkoopupdate toevoegen</button><button type="button" disabled={busy} onClick={()=>setPending({actie:'intrekken',accountId:a.id,releaseId:r.id})}>Dossiertoegang intrekken</button></>}{r.updates?.map(u=><div key={u.id}><p>{u.titel} · {u.actief?'Gedeeld':'Ingetrokken'}</p><p>{u.tekst}</p>{u.actief&&<button type="button" disabled={busy} onClick={()=>setPending({actie:'update_intrekken',accountId:a.id,releaseId:r.id,updateId:u.id})}>Update intrekken</button>}</div>)}</div>)}</article>)}</section>
 </>}
 {updateTarget&&state?.accounts.some(a=>a.id===updateTarget.accountId&&a.releases.some(r=>r.id===updateTarget.releaseId&&r.actief))&&<section aria-label="Persoonlijke verkoopupdate"><h3>Verkoopupdate delen</h3><p>Schrijf alleen informatie die de verkoper mag zien. Geen interne notities of kopersgegevens.</p><label>Titel update<input maxLength={100} value={updateTitle} onChange={e=>{setUpdateTitle(e.target.value);setUpdateConfirmed(false)}}/></label><label>Bericht aan verkoper<textarea maxLength={1000} rows={4} value={updateText} onChange={e=>{setUpdateText(e.target.value);setUpdateConfirmed(false)}}/></label><label><input type="checkbox" checked={updateConfirmed} onChange={e=>setUpdateConfirmed(e.target.checked)}/>Ik heb deze externe update gecontroleerd</label><button type="button" disabled={busy||!updateTitle.trim()||!updateText.trim()||!updateConfirmed} onClick={()=>setPending({actie:'update_delen',...updateTarget,titel:updateTitle.trim(),tekst:updateText.trim(),gecontroleerd:true})}>Update delen</button><button type="button" onClick={()=>setUpdateTarget(null)}>Annuleren</button></section>}
 {pending&&<div role="dialog" aria-label="Bevestig beheerhandeling"><p>Bevestig deze handeling in de reviewomgeving.</p><button type="button" disabled={busy} onClick={()=>void execute(pending)}>Bevestigen</button><button type="button" onClick={()=>setPending(null)}>Annuleren</button></div>}
 </section>
}
