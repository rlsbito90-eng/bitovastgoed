import PilotLegalDocuments from './PilotLegalDocuments';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import RegistrationNda from './RegistrationNda';
import PlatformAgreementGate from './PlatformAgreementGate';
import MyAgreements from './MyAgreements';
import MijnActiviteiten from './MijnActiviteiten';
import NotificationPreferences from './NotificationPreferences';
import AanbodOverzicht from './AanbodOverzicht';
import type { PortalAuth, Status } from './authClient';
import './external-v2.css';

const messages:Record<Status['status'],string>={
  in_beoordeling:'Je aanvraag is ontvangen. We beoordelen deze voordat we toegang verlenen.',
  goedgekeurd:'Je account is goedgekeurd, maar je actuele toegang kan niet worden bevestigd. Neem contact met ons op of controleer je status opnieuw.',
  afgewezen:'Je aanvraag is niet goedgekeurd. Neem contact met ons op als je vragen hebt.',
  opgeschort:'Je toegang is tijdelijk opgeschort.',
  ingetrokken:'Je toegang is beëindigd.',
};
export default function PortalApp({auth}:{auth:PortalAuth|null}){
  const [tab,setTab]=useState<'dashboard'|'aanbod'|'favorieten'|'activiteiten'|'overeenkomsten'|'profiel'>('dashboard');
  // Session-scoped identifiers only; never persist offer information or cross account boundaries.
  const [favorites,setFavorites]=useState<string[]>([]);
  const toggleFavorite=(id:string)=>setFavorites(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);
  const accountPanel=useRef<HTMLElement>(null);
  function selectAccess(next:'login'|'register'){setMode(next);setNotice('');accountPanel.current?.scrollIntoView({block:'start'});}
  const [mode,setMode]=useState<'login'|'register'>('login');
  const [email,setEmail]=useState('');
  const [status,setStatus]=useState<Status|null>(null);
  const [loading,setLoading]=useState(Boolean(auth));
  const [unavailable,setUnavailable]=useState(false);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const busyRef=useRef(false);
  const refreshRef=useRef<()=>void>(()=>{});
  const statusSequence=useRef(0);
  const signingOut=useRef(false);
  useEffect(()=>{
    if(!auth)return;
    let active=true;
    let timer:ReturnType<typeof setTimeout>|undefined;
    const refresh=()=>{
      if(signingOut.current)return;
      const request=++statusSequence.current;
      setLoading(true);setStatus(null);setUnavailable(false);setTab('dashboard');setFavorites([]);
      if(timer)clearTimeout(timer);
      timer=setTimeout(()=>{
        void auth.status().then(s=>{
          if(active&&request===statusSequence.current){setStatus(s);setUnavailable(false);}
        }).catch(()=>{
          if(active&&request===statusSequence.current){setStatus(null);setUnavailable(true);}
        }).finally(()=>{if(active&&request===statusSequence.current)setLoading(false);});
      },0);
    };
    refreshRef.current=refresh;
    const stop=auth.subscribe(refresh);
    refresh();
    return ()=>{active=false;statusSequence.current++;if(timer)clearTimeout(timer);stop();refreshRef.current=()=>{};};
  },[auth]);
  async function submit(e:FormEvent){
    e.preventDefault();
    if(!auth||busyRef.current)return;
    busyRef.current=true;setBusy(true);setNotice('');
    try{await auth.requestLink(email.trim(),mode==='register');}
    catch{/* Same outward response for any provider result. */}
    finally{
      setNotice('Als je aanvraag kan worden verwerkt, ontvang je een link per e-mail. Controleer ook je ongewenste e-mail. Probeer later opnieuw als je niets ontvangt.');
      busyRef.current=false;setBusy(false);
    }
  }
  async function logout(){
    if(!auth||busyRef.current)return;
    busyRef.current=true;signingOut.current=true;statusSequence.current++;setBusy(true);setNotice('');setStatus(null);setLoading(false);setUnavailable(true);setFavorites([]);
    try{await auth.signOut();setEmail('');setMode('login');signingOut.current=false;refreshRef.current();}
    catch{setNotice('Uitloggen is niet gelukt. Probeer opnieuw.');}
    finally{signingOut.current=false;busyRef.current=false;setBusy(false);}
  }
  const magAanbodZien=Boolean(auth?.aanbod&&status?.toegang&&!loading&&!unavailable);
  const registrationPending=Boolean(!loading&&!unavailable&&status?.status==='in_beoordeling'&&auth?.onboarding);
  return <div className="portal portal-external-v2">
    <header className="brand v2-brand"><div><span className="wordmark">BITO <b>CONNECT</b></span><small>Besloten vastgoednetwerk</small></div>{!status&&!loading&&!unavailable&&<nav aria-label="Hoofdnavigatie"><a href="#investeerders">Investeerders</a><a href="#verkopers">Verkopers</a>{auth&&<><button type="button" className="v2-outline" onClick={()=>selectAccess('login')}>Inloggen</button><button type="button" className="v2-gold" onClick={()=>selectAccess('register')}>Toegang aanvragen</button></>}</nav>}{auth?.seller&&(status||unavailable)&&<nav aria-label="Omgeving kiezen"><a href="/?omgeving=verkoper">Mijn verkoopomgeving</a></nav>}</header>
    {!status&&!loading&&!unavailable&&<><section className="v2-hero" aria-label="Bito Connect frontpage"><div><p className="eyebrow">BESLOTEN VASTGOEDNETWERK</p><h1>Vastgoedkansen buiten het openbare aanbod.</h1><p>Een professionele omgeving voor de aankoop en verkoop van geselecteerd beleggingsvastgoed en ontwikkellocaties.</p>{auth&&<div className="v2-actions"><button type="button" className="v2-gold" onClick={()=>selectAccess('register')}>Toegang aanvragen</button><button type="button" className="v2-outline" onClick={()=>selectAccess('login')}>Inloggen</button></div>}<small>Vertrouwelijk · Selectieve toegang · Rechtstreeks contact</small></div><svg viewBox="0 0 640 320" role="img" aria-label="Illustratieve architectuurschets, geen objectfoto"><rect width="640" height="320" fill="#dbe4e5"/><path d="M0 278H640V320H0Z" fill="#b9b8a8"/><path d="M90 275V124L340 80 548 126V275Z" fill="#bfa78e"/><path d="M340 80V275H548V126Z" fill="#425d69"/>{[0,1,2].map(y=>[0,1,2,3,4,5].map(x=><rect key={x+'-'+y} x={115+x*66} y={140+y*43} width="42" height="30" fill="#e1d5c2" stroke="#718691" strokeWidth="3"/>))}<path d="M55 275v-53M584 275v-59" stroke="#657968" strokeWidth="7"/><circle cx="55" cy="215" r="23" fill="#849887"/><circle cx="584" cy="209" r="24" fill="#849887"/></svg></section><section className="v2-audiences"><article id="investeerders" className="panel"><p className="eyebrow">01 / INVESTEERDERS</p><h2>Vind vastgoed dat bij je strategie past.</h2><p>Bekijk geselecteerde proposities en volg interesse, bezichtigingen en biedingen op één plek, uitsluitend na gecontroleerde toegang.</p>{auth&&<button type="button" className="primary" onClick={()=>selectAccess('register')}>Toegang aanvragen</button>}</article><article id="verkopers" className="panel"><p className="eyebrow">02 / VERKOPERS</p><h2>Inzicht in je verkooptraject.</h2><p>De verkopersomgeving is bedoeld voor presentatie, reacties en voortgang van uitsluitend eigen vrijgegeven objecten.</p>{auth?.seller?<a className="primary connect-profile-link" href="/?omgeving=verkoper">Naar mijn verkoopomgeving</a>:<p><strong>Verkopersdashboard nog niet geopend.</strong> Digitale verkopersakkoorden blijven via de bestaande persoonlijke link beschikbaar wanneer vrijgegeven.</p>}</article></section></>}
    <main className={magAanbodZien?"shell shell-aanbod":registrationPending?"shell shell-registration":"shell"}>
      {!magAanbodZien&&<section className="intro"><p className="eyebrow">VASTGOEDINVESTERINGEN</p><h1>Toegang tot ons investeringsaanbod.</h1><p>Bekijk geselecteerde proposities en reageer op vastgoedkansen die bij jouw strategie passen.</p>{auth&&!status&&!loading&&!unavailable&&<ol className="connect-access-steps" aria-label="Zo krijg je toegang"><li><strong>Verifieer je e-mailadres</strong><span>Via een beveiligde link, zonder wachtwoord.</span></li><li><strong>Voltooi je registratie</strong><span>Vul je gegevens in en bevestig de vereiste geheimhouding.</span></li><li><strong>Wacht op beoordeling</strong><span>Na interne goedkeuring kun je het vrijgegeven aanbod bekijken.</span></li></ol>}</section>}
      {magAanbodZien&&auth?.aanbod&&(()=>{
       const aanbod=auth.aanbod;
       const content=<div className="connect-workspace">
        <section className="connect-welcome v2-welcome"><p className="eyebrow">JOUW BESLOTEN VASTGOEDNETWERK</p><h1>Welkom terug.</h1><p>Bekijk de proposities waarvoor je toegang hebt en volg je activiteiten.</p></section>
        {<nav className="tabs v2-tabs" aria-label="Bito Connect"><button type="button" aria-pressed={tab==='dashboard'} onClick={()=>setTab('dashboard')}>Dashboard</button><button type="button" aria-pressed={tab==='favorieten'} onClick={()=>setTab('favorieten')}>Favorieten</button><button type="button" aria-pressed={tab==='aanbod'} onClick={()=>setTab('aanbod')}>Investeringsaanbod</button>{aanbod.voorwaarden?.activities&&<button type="button" aria-pressed={tab==='activiteiten'} onClick={()=>setTab('activiteiten')}>Mijn activiteiten</button>}{auth.agreements&&<button type="button" aria-pressed={tab==='overeenkomsten'} onClick={()=>setTab('overeenkomsten')}>Mijn overeenkomsten</button>}<button type="button" aria-pressed={tab==='profiel'} onClick={()=>setTab('profiel')}>Mijn zoekprofiel</button></nav>}
        {tab==='dashboard'&&<section className="v2-dashboard" aria-label="Investeerdersdashboard"><article className="panel"><h2>Investeringsaanbod</h2><p>Bekijk de op dit moment vrijgegeven proposities.</p><button className="primary" onClick={()=>setTab('aanbod')}>Bekijk aanbod</button></article><article className="panel"><h2>Favorieten</h2><p>Bewaar proposities tijdelijk tijdens deze sessie.</p><button className="secondary" onClick={()=>setTab('favorieten')}>Bekijk favorieten</button></article>{aanbod.voorwaarden?.activities&&<article className="panel"><h2>Mijn activiteiten</h2><p>Volg de status van je reacties.</p><button className="secondary" onClick={()=>setTab('activiteiten')}>Bekijk activiteiten</button></article>}</section>}
        {tab==='profiel'?<section className="panel connect-profile" aria-label="Mijn zoekprofiel"><h2>Mijn zoekprofiel</h2><p>Zijn je aankoopcriteria gewijzigd? Geef je actuele vastgoedtypen, regio's, investeringsbudget en eventuele voorwaarden door via ons bestaande investeringsprofiel.</p><p>Het formulier opent op de website. Je inzending wordt afzonderlijk verwerkt; bestaande CRM-gegevens worden niet rechtstreeks vanuit Bito Connect gewijzigd.</p><a className="primary connect-profile-link" href="https://bitovastgoed.nl/investeringsprofiel/" target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Investeringsprofiel doorgeven (nieuw venster)</a>{auth.preferences&&<NotificationPreferences request={auth.preferences}/>}</section>:tab==='overeenkomsten'&&auth.agreements?<MyAgreements load={auth.agreements.receipts} download={auth.agreements.download} downloadRegistration={auth.agreements.downloadRegistration}/>:tab==='activiteiten'&&aanbod.voorwaarden?.activities?<MijnActiviteiten load={aanbod.voorwaarden.activities}/>:<AanbodOverzicht key={tab} load={aanbod.lijst} detail={aanbod.detail} media={aanbod.media} brochure={aanbod.brochure} voorwaarden={aanbod.voorwaarden} versioned={auth.agreements?.object} favorites={favorites} onToggleFavorite={toggleFavorite} favoritesOnly={tab==='favorieten'}/>}
       </div>;
       return auth.agreements?<PlatformAgreementGate request={auth.agreements.platform} download={auth.agreements.downloadPlatform}>{content}</PlatformAgreementGate>:content;
      })()}
      <section className="panel" aria-label="Accounttoegang" ref={accountPanel}>
        {!auth?<><h2>Bito Connect is nog niet geopend.</h2><p>Er worden momenteel geen registraties of inlogverzoeken verwerkt.</p></>:
        loading?<p role="status">Toegang controleren…</p>:
        unavailable?<><h2>Toegang tijdelijk niet beschikbaar</h2><p>We kunnen je accountstatus niet controleren. Er wordt geen aanbod vrijgegeven.</p><button className="primary" disabled={busy} onClick={()=>refreshRef.current()}>Opnieuw controleren</button><button className="secondary" disabled={busy} onClick={()=>void logout()}>Uitloggen</button></>:
        status?<><p className="eyebrow">JOUW ACCOUNT</p><h2>{status.toegang?'Welkom':'Accountstatus'}</h2><p className="connect-account-state" data-state={status.toegang?'approved':status.status}>{status.toegang?'Toegang actief':status.status==='in_beoordeling'?'In beoordeling':status.status==='afgewezen'?'Niet goedgekeurd':status.status==='opgeschort'?'Opgeschort':status.status==='ingetrokken'?'Beëindigd':'Toegang niet bevestigd'}</p><p>{status.toegang?'Je accountstatus is gecontroleerd. Eventuele vereiste akkoorden worden afzonderlijk gecontroleerd.':status.status==='in_beoordeling'&&auth?.onboarding?'Je aanvraag is in behandeling. Voltooi zo nodig je registratie en geheimhouding. Na ontvangst beoordelen wij je gegevens.':messages[status.status]}</p><button className="secondary" disabled={busy} onClick={()=>refreshRef.current()}>Status vernieuwen</button><button className="secondary" disabled={busy} onClick={()=>void logout()}>Uitloggen</button></>:
        <><div className="tabs"><button type="button" aria-pressed={mode==='login'} disabled={busy} onClick={()=>{setMode('login');setNotice('');}}>Inloggen</button><button type="button" aria-pressed={mode==='register'} disabled={busy} onClick={()=>{setMode('register');setNotice('');}}>Toegang aanvragen</button></div>
        <h2>{mode==='login'?'Welkom terug':'Toegang aanvragen'}</h2><p>{auth.pilotLegal&&!auth.regularRegistration?'Dit platform is momenteel uitsluitend op uitnodiging. Gebruik het e-mailadres waarmee je bent uitgenodigd.':mode==='login'?'Ontvang een beveiligde inloglink per e-mail.':'Verifieer je e-mailadres. Wij beoordelen daarna je aanvraag.'}</p>
        {auth.pilotLegal&&<PilotLegalDocuments documents={auth.pilotLegal.documents}/>}
        <form onSubmit={submit}><label htmlFor="email">E-mailadres</label><input id="email" type="email" autoComplete="email" required maxLength={254} value={email} disabled={busy} onChange={e=>{setEmail(e.target.value);setNotice('');}}/><button className="primary" disabled={busy}>{busy?'Verwerken…':mode==='login'?'Inloglink aanvragen':'Verificatielink aanvragen'}</button></form></>}
        {notice&&<div className="connect-notice" role="status">{notice}</div>}
      </section>
      {registrationPending&&auth?.onboarding&&<RegistrationNda request={auth.onboarding.request} download={auth.onboarding.download} pilotLegal={auth.pilotLegal}/>}
    </main>
    <footer>Bito Connect · Een initiatief van Bito Vastgoed</footer>
  </div>;
}
