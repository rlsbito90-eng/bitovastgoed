import {useEffect,useRef,useState} from 'react';
import {sellerInbox,type SellerInbox,type SellerInboxRow,type SellerAdminCommand} from '@/lib/portal/sellerAdminReviewContract';
import SellerConversation from '../../../portal/SellerConversation';
import './seller-inbox-review.css';
type Send=(cmd:SellerAdminCommand,signal?:AbortSignal)=>Promise<unknown>;
export default function SellerInboxReview({send,initialReleaseId=null,autoLoad=false}:{send:Send;initialReleaseId?:string|null;autoLoad?:boolean}){
 const [page,setPage]=useState<SellerInbox|null>(null),[filter,setFilter]=useState(false),[selected,setSelected]=useState<SellerInboxRow|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const active=useRef<AbortController|null>(null),epoch=useRef(0);
 useEffect(()=>()=>{active.current?.abort();epoch.current++},[]);
 async function load(only=filter,keepSelection=false,target:string|null=null){
  active.current?.abort();const c=new AbortController(),n=++epoch.current;active.current=c;setBusy(true);setError(false);setPage(null);if(!keepSelection)setSelected(null);
  try{const p=sellerInbox.parse(await send({actie:'inbox',alleenReactieNodig:only},c.signal));if(!c.signal.aborted&&n===epoch.current){setPage(p);if(target)setSelected(p.items.find(r=>r.releaseId===target)??null);else if(keepSelection)setSelected(old=>old&&p.items.some(r=>r.releaseId===old.releaseId)?old:null)}}
  catch{if(!c.signal.aborted&&n===epoch.current){setError(true);setSelected(null)}}finally{if(!c.signal.aborted&&n===epoch.current)setBusy(false)}
 }
 useEffect(()=>{if(autoLoad)void load(false,false,initialReleaseId)},[send,autoLoad,initialReleaseId]);
 return <section className="seller-inbox-review" aria-label="Centrale berichteninbox">
 <header><div><p className="sd-kicker">COMMUNICATIE</p><h2>Berichteninbox</h2><p>Gesprekken bij actieve verkoopdossiers.</p></div><button type="button" className="secondary" disabled={busy} onClick={()=>void load()}>{page?'Inbox vernieuwen':'Berichteninbox laden'}</button></header>
 {page&&<div className="sib-summary"><div><small>Getoonde gesprekken</small><strong>{page.items.length}{page.meer?'+':''}</strong></div><div><small>Waarop Bito nog niet heeft geantwoord</small><strong>{page.items.filter(r=>r.reactieNodig).length}{page.meer?'+':''}</strong></div></div>}
 <div className="sib-filter" role="group" aria-label="Gespreksfilter"><button type="button" className="secondary" aria-pressed={!filter} disabled={busy} onClick={()=>{setFilter(false);void load(false)}}>Alle gesprekken</button><button type="button" className="secondary" aria-pressed={filter} disabled={busy} onClick={()=>{setFilter(true);void load(true)}}>Reactie nodig</button></div>
 {busy&&<p role="status">Inbox laden…</p>}{error&&<p role="alert">Inbox niet beschikbaar. Controleer je sessie opnieuw.</p>}
 {page&&<><p className="sd-muted">Reactie nodig betekent: het laatste bericht is van de verkoper. Dit is geen leesstatus of juridische afhandeling.</p>{page.meer&&<p>Meer dan 100 gesprekken voldoen aan de selectie. Oudere gesprekken zijn niet in dit overzicht opgenomen.</p>}
 <div className="sib-list">{page.items.length?page.items.map(r=><article key={r.releaseId} className="sib-row"><div><strong>{r.titel}</strong><p>{r.email}</p><p className="sib-preview">{r.laatsteBericht.samenvatting}</p><small>{new Intl.DateTimeFormat('nl-NL',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Amsterdam'}).format(new Date(r.laatsteBericht.datum))}</small></div><div><span className={r.reactieNodig?'sib-reply':'sib-answered'}>{r.reactieNodig?'Reactie nodig':'Bito antwoordde als laatste'}</span><button type="button" className="secondary" onClick={()=>setSelected(r)}>Open gesprek<span className="sr-only"> {r.titel}</span></button></div></article>):<p>Geen gesprekken in deze selectie.</p>}</div></>}
 {selected&&<div className="sib-thread"><header><div><strong>{selected.titel}</strong><p>{selected.email}</p></div><button type="button" className="secondary" onClick={()=>{setSelected(null);void load()}}>Terug naar inbox</button></header><SellerConversation key={selected.releaseId} internal releaseId={selected.releaseId} client={(cmd,signal)=>cmd.actie==='lezen'?send({actie:'gesprek_lezen',accountId:selected.accountId,releaseId:cmd.releaseId},signal):send({actie:'bericht_beantwoorden',accountId:selected.accountId,releaseId:cmd.releaseId,requestId:cmd.requestId,tekst:cmd.tekst},signal)}/></div>}
 </section>
}
