import {useEffect,useRef,useState,type FormEvent} from 'react';
import type {PortalAuth,SellerWorkspaceAuth} from './authClient';
import SellerDashboard from './SellerDashboard';
import PilotLegalDocuments from './PilotLegalDocuments';
import {legalDocumentReferences,type PilotLegalDocuments as LegalDocuments} from './pilotLegalContract';
import SellerIntake from './SellerIntake';
import './seller-dashboard.css';
import './external-v2.css';
function SellerAccount({seller,sessionKey}:{seller:SellerWorkspaceAuth;sessionKey:string}){
 const [tab,setTab]=useState<'dossiers'|'aanmelden'>('dossiers'),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>()=>pending.current?.abort(),[]);
 async function request(){
  if(pending.current)return;const c=new AbortController();pending.current=c;setBusy(true);setNotice('');
  try{await seller.requestAccess(c.signal);if(!c.signal.aborted)setNotice('Je toegangsaanvraag is ontvangen. Bito beoordeelt deze voordat verkoopdossiers worden gedeeld.');}
  catch{if(!c.signal.aborted)setNotice('De aanvraag is niet bevestigd. Controleer je toegang of neem contact op met Bito.');}
  finally{pending.current=null;if(!c.signal.aborted)setBusy(false);}
 }
 return <div className="connect-workspace">
  <nav className="tabs v2-tabs" aria-label="Verkopersomgeving"><button type="button" aria-pressed={tab==='dossiers'} onClick={()=>setTab('dossiers')}>Mijn verkoopdossiers</button><button type="button" aria-pressed={tab==='aanmelden'} onClick={()=>setTab('aanmelden')}>Vastgoed aanmelden</button></nav>
  <section className="panel"><h2>Toegang tot je verkoopomgeving</h2><p>Bito beoordeelt je aanvraag en bepaalt welke dossiers voor jou worden vrijgegeven.</p><button className="secondary" disabled={busy} onClick={()=>void request()}>Verkoperstoegang aanvragen</button>{notice&&<p role="status">{notice}</p>}</section>
  {tab==='dossiers'?<SellerDashboard load={seller.dashboard} sessionKey={sessionKey} loadPhoto={seller.photo} conversation={seller.conversation}/>:<><SellerIntake client={seller.intake} fileClient={seller.documentsPaused?undefined:seller.files}/>{seller.documentsPaused&&<section className="panel" aria-label="Documenten"><h3>Documenten aanleveren</h3><p>Je kunt vastgoed alvast aanmelden. Het uploaden van vertrouwelijke documenten is tijdelijk niet beschikbaar. We nemen zo nodig rechtstreeks contact met je op voor een veilige aanlevering.</p></section>}</>}
 </div>;
}
/** No seller dossier or intake component is mounted before current acceptance. */
function SellerLegalGate({seller,sessionKey,documents}:{seller:SellerWorkspaceAuth;sessionKey:string;documents:LegalDocuments}){
 const [state,setState]=useState<'loading'|'required'|'accepted'|'error'>('loading');
 const [confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[attempt,setAttempt]=useState(0);
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>{
  const controller=new AbortController();pending.current=controller;setState('loading');setConfirmed(false);setBusy(false);
  if(!seller.legal){setState('error');return ()=>controller.abort();}
  void seller.legal({actie:'lezen'},controller.signal).then(result=>{
   if(!controller.signal.aborted)setState(result.accepted?'accepted':'required');
  }).catch(()=>{if(!controller.signal.aborted)setState('error');});
  return ()=>controller.abort();
 },[seller,sessionKey,documents,attempt]);
 async function accept(){
  const controller=pending.current;
  if(!controller||controller.signal.aborted||!confirmed||busy||!seller.legal||state!=='required')return;
  setBusy(true);
  try{
   const result=await seller.legal({actie:'bevestigen',legal:{...legalDocumentReferences(documents),termsAccepted:true}},controller.signal);
   if(!controller.signal.aborted)setState(result.accepted?'accepted':'error');
  }catch{if(!controller.signal.aborted)setState('error');}
  finally{if(!controller.signal.aborted)setBusy(false);}
 }
 if(state==='accepted')return <SellerAccount seller={seller} sessionKey={sessionKey}/>;
 return <section className="panel"><h1>Juridische registratie</h1>
 {state==='loading'?<p role="status">Registratie controleren…</p>:state==='error'?<><p role="alert">De actuele documentversies of je registratie konden niet worden bevestigd. Vernieuw de pagina als de documenten zijn gewijzigd.</p><button className="secondary" onClick={()=>setAttempt(a=>a+1)}>Opnieuw controleren</button></>:<>
 <p>Lees de gebruiksvoorwaarden en privacyverklaring voordat je de verkoopomgeving gebruikt.</p>
 <PilotLegalDocuments documents={documents} accepted={confirmed} onAccept={setConfirmed} disabled={busy}/>
 <button className="primary" disabled={!confirmed||busy} onClick={()=>void accept()}>{busy?'Registratie bevestigen…':'Akkoord vastleggen en doorgaan'}</button>
 </>}
 </section>;
}
/** Dedicated seller workspace independent of investor-account status.
 * Real same-origin API clients only; authorization remains server-side. */
export default function SellerWorkspace({auth}:{auth:PortalAuth|null}){
 const seller=auth?.seller;
 const [session,setSession]=useState<string|null>(null),[checking,setChecking]=useState(Boolean(seller)),[error,setError]=useState(false);
 const identity=useRef<string|null>(null);
 const [email,setEmail]=useState(''),[mode,setMode]=useState<'login'|'register'>('login'),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[epoch,setEpoch]=useState(0);
 const sequence=useRef(0),working=useRef(false),signingOut=useRef(false),refresh=useRef(()=>{});
 useEffect(()=>{
  if(!auth||!seller)return;let active=true;let timer:ReturnType<typeof setTimeout>|undefined;
  const read=()=>{if(signingOut.current)return;const n=++sequence.current;setSession(null);setChecking(true);setError(false);setEpoch(e=>e+1);
   if(timer)clearTimeout(timer);
   timer=setTimeout(()=>{void seller.sessionKey().then(key=>{if(active&&n===sequence.current){identity.current=key;setSession(key);}}).catch(()=>{if(active&&n===sequence.current)setError(true);}).finally(()=>{if(active&&n===sequence.current)setChecking(false);});},0);
  };
  refresh.current=read;
  const stop=seller.subscribeIdentity(key=>{
   if(!active||signingOut.current)return;
   if(timer)clearTimeout(timer);sequence.current++;
   if(identity.current!==key){identity.current=key;setEpoch(e=>e+1);setSession(key);}
   else setSession(key);
   setChecking(false);setError(false);
  });
  read();
  return()=>{active=false;sequence.current++;if(timer)clearTimeout(timer);stop();refresh.current=()=>{};};
 },[auth,seller]);
 async function submit(e:FormEvent){e.preventDefault();if(!auth||!seller||working.current)return;working.current=true;setBusy(true);setNotice('');
  try{await auth.requestLink(email.trim(),mode==='register'&&(!auth.pilotLegal||auth.regularRegistration===true),'seller');}catch{/* Identical external response prevents account discovery. */}
  finally{setNotice('Als je verzoek kan worden verwerkt, ontvang je een beveiligde inloglink per e-mail.');working.current=false;setBusy(false);}
 }
 async function logout(){if(!auth||working.current)return;working.current=true;signingOut.current=true;sequence.current++;identity.current=null;setSession(null);setChecking(false);setBusy(true);setError(true);setNotice('');
  try{await auth.signOut();setEmail('');setMode('login');signingOut.current=false;refresh.current();}
  catch{setNotice('Uitloggen is niet gelukt. Probeer opnieuw.');}
  finally{signingOut.current=false;working.current=false;setBusy(false);}
 }
 return <div className="portal portal-external-v2"><header className="brand v2-brand"><div><span className="wordmark">BITO <b>CONNECT</b></span><small>Besloten verkoopomgeving</small></div><nav aria-label="Hoofdnavigatie"><a href="/">Investeerdersomgeving</a>{(session||error)&&<button type="button" className="v2-outline" disabled={busy} onClick={()=>void logout()}>Uitloggen</button>}</nav></header>
 <main className={session&&!checking&&!error?'shell shell-aanbod':'shell shell-registration'}>
  {!seller?<section className="panel"><h1>Verkoopomgeving</h1><p>De verkopersomgeving is momenteel niet toegankelijk.</p><a href="/">Terug naar Bito Connect</a></section>:
  checking?<section className="panel"><p role="status">Sessie controleren…</p></section>:
  error?<section className="panel"><h2>Toegang tijdelijk niet beschikbaar</h2><p>Er worden geen verkoopdossiers getoond.</p>{notice&&<p role="alert">{notice}</p>}<button className="secondary" onClick={()=>refresh.current()}>Opnieuw controleren</button></section>:
  session?(auth?.pilotLegal?<SellerLegalGate key={session+':'+epoch} seller={seller} sessionKey={session+':'+epoch} documents={auth.pilotLegal.documents}/>:<SellerAccount key={session+':'+epoch} seller={seller} sessionKey={session+':'+epoch}/>):
  <section className="panel"><p className="eyebrow">BITO CONNECT / VERKOPERS</p><h1>Je vastgoed. Jouw verkooptraject.</h1><p>{auth?.pilotLegal&&!auth.regularRegistration?'Gebruik het e-mailadres waarvoor toegang is voorbereid. Na verificatie kun je een verkoopdossier aanvragen of vastgoed vertrouwelijk aanmelden.':'Vraag toegang aan of log in met je e-mailadres. Bekijk uitsluitend jouw vrijgegeven verkoopdossiers en meld nieuw vastgoed vertrouwelijk aan.'}</p><div className="tabs"><button type="button" aria-pressed={mode==='login'} onClick={()=>{setMode('login');setNotice('')}}>Inloggen</button>{(!auth?.pilotLegal||auth.regularRegistration)&&<button type="button" aria-pressed={mode==='register'} onClick={()=>{setMode('register');setNotice('')}}>Registreren</button>}</div><form onSubmit={submit}><label>E-mailadres<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label><button type="submit" className="primary" disabled={busy}>{mode==='login'||(auth?.pilotLegal&&!auth.regularRegistration)?'Inloglink aanvragen':'Registratielink aanvragen'}</button></form>{auth?.pilotLegal&&<PilotLegalDocuments documents={auth.pilotLegal.documents}/>} {notice&&<p role="status">{notice}</p>}</section>}
 </main></div>;
}
