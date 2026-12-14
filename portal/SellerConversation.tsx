import {useEffect,useRef,useState} from 'react';
import {conversationPage,conversationReceipt,messageText,type ConversationClient,type ConversationPage} from './sellerConversationContract';
export default function SellerConversation({releaseId,client,internal=false}:{releaseId:string;client:ConversationClient;internal?:boolean}){
 const [page,setPage]=useState<ConversationPage|null>(null),[draft,setDraft]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[uncertain,setUncertain]=useState(false);
 const active=useRef<AbortController|null>(null),running=useRef(false),request=useRef<{id:string;tekst:string}|null>(null);
 useEffect(()=>()=>{active.current?.abort()},[]);
 async function run(send:boolean){
  if(running.current)return;const parsed=messageText.safeParse(draft);if(send&&!parsed.success)return;
  if(send&&!request.current&&parsed.success)request.current={id:crypto.randomUUID(),tekst:parsed.data};
  running.current=true;const c=new AbortController();active.current=c;setBusy(true);setError('');setNotice('');
  try{
   if(send&&request.current){conversationReceipt.parse(await client({actie:'versturen',releaseId,requestId:request.current.id,tekst:request.current.tekst},c.signal));if(c.signal.aborted)return;request.current=null;setDraft('');setUncertain(false);setNotice('Bericht geregistreerd.')}
   const result=conversationPage.parse(await client({actie:'lezen',releaseId},c.signal));if(!c.signal.aborted)setPage(result);
  }catch{if(!c.signal.aborted){setPage(null);if(request.current)setUncertain(true);setError(request.current?'Ontvangst niet bevestigd. Probeer hetzelfde bericht opnieuw.':'Gesprek niet beschikbaar. Controleer de toegang opnieuw.')}}finally{running.current=false;if(!c.signal.aborted)setBusy(false)}
 }
 return <section className="sd-section sd-conversation" aria-label="Dossiergesprek"><div className="sd-section-head"><div><p className="sd-kicker">{internal?'DOSSIERCOMMUNICATIE':'PERSOONLIJK CONTACT'}</p><h3>{internal?'Gesprek met verkoper':'Jouw contact met Bito'}</h3></div><span className="sd-contact-avatar" aria-hidden="true">B</span></div>
 <p className="sd-muted">{internal?'Berichten worden uitsluitend met dit verkopersaccount gedeeld.':'Stel een vraag over je verkooptraject. Je bericht blijft gekoppeld aan dit dossier.'}</p>
 <button type="button" className="secondary" disabled={busy} onClick={()=>void run(false)}>{page?'Gesprek vernieuwen':'Gesprek openen'}</button>
 {busy&&<p role="status">Gesprek verwerken…</p>}{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {page&&<div className="sd-message-list">{page.items.length?page.items.map(m=><article key={m.id} className={'sd-message '+((internal?m.richting==='bito':m.richting==='verkoper')?'own':'other')}><header><strong>{m.richting==='bito'?'Bito Vastgoed':internal?'Verkoper':'Jij'}</strong><time dateTime={m.datum}>{new Intl.DateTimeFormat('nl-NL',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Amsterdam'}).format(new Date(m.datum))}</time></header><p>{m.tekst}</p></article>):<p className="sd-muted">Nog geen berichten in dit dossier.</p>}</div>}
 {(page||uncertain)&&<div className="sd-message-compose"><label>{internal?'Antwoord aan verkoper':'Jouw bericht'}<textarea rows={3} maxLength={2000} value={draft} disabled={busy||uncertain} onChange={e=>setDraft(e.target.value)}/></label><small>{draft.length}/2000 · geen bijlagen of e-mailverzending</small><button type="button" className="sd-primary" disabled={busy||!messageText.safeParse(draft).success} onClick={()=>void run(true)}>{uncertain?'Zelfde bericht opnieuw proberen':internal?'Antwoord versturen':'Bericht versturen'}</button></div>}
 </section>
}
