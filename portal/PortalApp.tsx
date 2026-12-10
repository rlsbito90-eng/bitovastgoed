import PilotLegalDocuments from './PilotLegalDocuments';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import RegistrationNda from './RegistrationNda';
import PlatformAgreementGate from './PlatformAgreementGate';
import MyAgreements from './MyAgreements';
import MijnActiviteiten from './MijnActiviteiten';
import NotificationPreferences from './NotificationPreferences';
import AanbodOverzicht from './AanbodOverzicht';
import type { PortalAuth, Status } from './authClient';

const messages:Record<Status['status'],string>={
  in_beoordeling:'Je aanvraag is ontvangen. We beoordelen deze voordat we toegang verlenen.',
  goedgekeurd:'Je account is goedgekeurd, maar je actuele toegang kan niet worden bevestigd. Neem contact met ons op of controleer je status opnieuw.',
  afgewezen:'Je aanvraag is niet goedgekeurd. Neem contact met ons op als je vragen hebt.',
  opgeschort:'Je toegang is tijdelijk opgeschort.',
  ingetrokken:'Je toegang is beëindigd.',
};
export default function PortalApp({auth}:{auth:PortalAuth|null}){
  const [tab,setTab]=useState<'aanbod'|'activiteiten'|'overeenkomsten'|'profiel'>('aanbod');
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
      setLoading(true);setStatus(null);setUnavailable(false);setTab('aanbod');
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
    busyRef.current=true;signingOut.current=true;statusSequence.current++;setBusy(true);setNotice('');setStatus(null);setLoading(false);setUnavailable(true);
    try{await auth.signOut();setEmail('');setMode('login');signingOut.current=false;refreshRef.current();}
    catch{setNotice('Uitloggen is niet gelukt. Probeer opnieuw.');}
    finally{signingOut.current=false;busyRef.current=false;setBusy(false);}
  }
  const magAanbodZien=Boolean(auth?.aanbod&&status?.toegang&&!loading&&!unavailable);
  const registrationPending=Boolean(!loading&&!unavailable&&status?.status==='in_beoordeling'&&auth?.onboarding);
  return <div className="portal">
    <header className="brand"><span className="wordmark">BITO CONNECT</span><span>Besloten vastgoednetwerk</span></header>
    <main className={magAanbodZien?"shell shell-aanbod":registrationPending?"shell shell-registration":"shell"}>
      {!magAanbodZien&&<section className="intro"><p className="eyebrow">VASTGOEDINVESTERINGEN</p><h1>Toegang tot ons investeringsaanbod.</h1><p>Bekijk geselecteerde proposities en reageer op vastgoedkansen die bij jouw strategie passen.</p>{auth&&!status&&!loading&&!unavailable&&<ol className="connect-access-steps" aria-label="Zo krijg je toegang"><li><strong>Verifieer je e-mailadres</strong><span>Via een beveiligde link, zonder wachtwoord.</span></li><li><strong>Voltooi je registratie</strong><span>Vul je gegevens in en bevestig de vereiste geheimhouding.</span></li><li><strong>Wacht op beoordeling</strong><span>Na interne goedkeuring kun je het vrijgegeven aanbod bekijken.</span></li></ol>}</section>}
      {magAanbodZien&&auth?.aanbod&&(()=>{
       const aanbod=auth.aanbod;
       const content=<div className="connect-workspace">
        <section className="connect-welcome"><p className="eyebrow">JOUW BESLOTEN VASTGOEDNETWERK</p><h1>Welkom terug.</h1><p>Bekijk de proposities waarvoor je toegang hebt en volg je activiteiten.</p></section>
        {<nav className="tabs" aria-label="Bito Connect"><button type="button" aria-pressed={tab==='aanbod'} onClick={()=>setTab('aanbod')}>Investeringsaanbod</button>{aanbod.voorwaarden?.activities&&<button type="button" aria-pressed={tab==='activiteiten'} onClick={()=>setTab('activiteiten')}>Mijn activiteiten</button>}{auth.agreements&&<button type="button" aria-pressed={tab==='overeenkomsten'} onClick={()=>setTab('overeenkomsten')}>Mijn overeenkomsten</button>}<button type="button" aria-pressed={tab==='profiel'} onClick={()=>setTab('profiel')}>Mijn zoekprofiel</button></nav>}
        {tab==='profiel'?<section className="panel connect-profile" aria-label="Mijn zoekprofiel"><h2>Mijn zoekprofiel</h2><p>Zijn je aankoopcriteria gewijzigd? Geef je actuele vastgoedtypen, regio's, investeringsbudget en eventuele voorwaarden door via ons bestaande investeringsprofiel.</p><p>Het formulier opent op de website. Je inzending wordt afzonderlijk verwerkt; bestaande CRM-gegevens worden niet rechtstreeks vanuit Bito Connect gewijzigd.</p><a className="primary connect-profile-link" href="https://bitovastgoed.nl/investeringsprofiel/" target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Investeringsprofiel doorgeven (nieuw venster)</a>{auth.preferences&&<NotificationPreferences request={auth.preferences}/>}</section>:tab==='overeenkomsten'&&auth.agreements?<MyAgreements load={auth.agreements.receipts} download={auth.agreements.download} downloadRegistration={auth.agreements.downloadRegistration}/>:tab==='activiteiten'&&aanbod.voorwaarden?.activities?<MijnActiviteiten load={aanbod.voorwaarden.activities}/>:<AanbodOverzicht load={aanbod.lijst} detail={aanbod.detail} media={aanbod.media} brochure={aanbod.brochure} voorwaarden={aanbod.voorwaarden} versioned={auth.agreements?.object}/>}
       </div>;
       return auth.agreements?<PlatformAgreementGate request={auth.agreements.platform} download={auth.agreements.downloadPlatform}>{content}</PlatformAgreementGate>:content;
      })()}
      <section className="panel" aria-label="Accounttoegang">
        {!auth?<><h2>Bito Connect is nog niet geopend.</h2><p>Er worden momenteel geen registraties of inlogverzoeken verwerkt.</p></>:
        loading?<p role="status">Toegang controleren…</p>:
        unavailable?<><h2>Toegang tijdelijk niet beschikbaar</h2><p>We kunnen je accountstatus niet controleren. Er wordt geen aanbod vrijgegeven.</p><button className="primary" disabled={busy} onClick={()=>refreshRef.current()}>Opnieuw controleren</button><button className="secondary" disabled={busy} onClick={()=>void logout()}>Uitloggen</button></>:
        status?<><p className="eyebrow">JOUW ACCOUNT</p><h2>{status.toegang?'Welkom':'Accountstatus'}</h2><p className="connect-account-state" data-state={status.toegang?'approved':status.status}>{status.toegang?'Toegang actief':status.status==='in_beoordeling'?'In beoordeling':status.status==='afgewezen'?'Niet goedgekeurd':status.status==='opgeschort'?'Opgeschort':status.status==='ingetrokken'?'Beëindigd':'Toegang niet bevestigd'}</p><p>{status.toegang?'Je accountstatus is gecontroleerd. Eventuele vereiste akkoorden worden afzonderlijk gecontroleerd.':status.status==='in_beoordeling'&&auth?.onboarding?'Je aanvraag is in behandeling. Voltooi zo nodig je registratie en geheimhouding. Na ontvangst beoordelen wij je gegevens.':messages[status.status]}</p><button className="secondary" disabled={busy} onClick={()=>refreshRef.current()}>Status vernieuwen</button><button className="secondary" disabled={busy} onClick={()=>void logout()}>Uitloggen</button></>:
        <><div className="tabs"><button type="button" aria-pressed={mode==='login'} disabled={busy} onClick={()=>{setMode('login');setNotice('');}}>Inloggen</button><button type="button" aria-pressed={mode==='register'} disabled={busy} onClick={()=>{setMode('register');setNotice('');}}>Toegang aanvragen</button></div>
        <h2>{mode==='login'?'Welkom terug':'Toegang aanvragen'}</h2><p>{auth.pilotLegal?'Deze pilot is uitsluitend op uitnodiging. Gebruik het e-mailadres waarmee je bent uitgenodigd.':mode==='login'?'Ontvang een beveiligde inloglink per e-mail.':'Verifieer je e-mailadres. Wij beoordelen daarna je aanvraag.'}</p>
        {auth.pilotLegal&&<PilotLegalDocuments documents={auth.pilotLegal.documents}/>}
        <form onSubmit={submit}><label htmlFor="email">E-mailadres</label><input id="email" type="email" autoComplete="email" required maxLength={254} value={email} disabled={busy} onChange={e=>{setEmail(e.target.value);setNotice('');}}/><button className="primary" disabled={busy}>{busy?'Verwerken…':mode==='login'?'Inloglink aanvragen':'Verificatielink aanvragen'}</button></form></>}
        {notice&&<div className="connect-notice" role="status">{notice}</div>}
      </section>
      {registrationPending&&auth?.onboarding&&<RegistrationNda request={auth.onboarding.request} download={auth.onboarding.download} pilotLegal={auth.pilotLegal}/>}
    </main>
    <footer>Bito Connect · Een initiatief van Bito Vastgoed</footer>
  </div>;
}
