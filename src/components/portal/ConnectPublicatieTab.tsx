import {useEffect,useMemo,useRef,useState} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {connectHref,isConnectPath} from '@/lib/portal/connectNavigation';
import {Button} from '@/components/ui/button';
import {supabase} from '@/integrations/supabase/client';
import {useAuth} from '@/hooks/useAuth';
import {useDataStore} from '@/hooks/useDataStore';
import {maakStandaardConcept,type Locatieweergave,type StandaardConcept} from '@/lib/portal/standaardConcept';
import {maakDossierVoorstellen} from '@/lib/portal/dossierVoorstellen';
import {projectPresentatie} from '../../../portal/presentatie';
import {dossierMediaOpties} from '@/lib/portal/mediaSelectie';
import ConnectMandaatLink from './ConnectMandaatLink';
import ConnectMandaat from './ConnectMandaat';
import ConnectMandaatVerlenging from './ConnectMandaatVerlenging';
import {maakObjectConfigClient} from '@/lib/portal/objectTermsConfigClient';
import {maakTypedObjectConfigClient} from '@/lib/portal/typedObjectConfigReview';
import PublicatieBeheer from './PublicatieBeheer';
import {maakConnectPublicatieClient,type PublicatieWorkspace,type PublicatieCommand} from '@/lib/portal/connectPublicatieClient';

/** Mounted only within the internal object detail. Feature disabled by default. */
export default function ConnectPublicatieTab({objectId,onderdeel='publicatie'}:{objectId:string;onderdeel?:'publicatie'|'mandaat'}){
 const auth=useAuth();
 const route=useLocation();
 function dossierHref(tab:'publicatie'|'dealflow'|'dossier',anchor=''){
  if(isConnectPath(route.pathname))return connectHref(tab==='publicatie'?'publicaties':tab==='dealflow'?'reacties':anchor==='#connect-mandaat'?'mandaten':'akkoorden',{objectId,search:route.search});
  const source=new URLSearchParams(route.search);
  const target=new URLSearchParams({tab});
  for(const key of ['connectReactie','connectZonderTaak']){
   const value=source.get(key);if(value!==null)target.set(key,value);
  }
  return '/objecten/'+objectId+'?'+target.toString()+anchor;
 }
 const isPublicatie=onderdeel==='publicatie';
 const store=useDataStore();
 const [workspace,setWorkspace]=useState<PublicatieWorkspace|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState(false);
 const [refresh,setRefresh]=useState(0);
 const [locatie,setLocatie]=useState<Locatieweergave|null>(null);
 const [nieuwConcept,setNieuwConcept]=useState<{id:string;standaard:StandaardConcept}|null>(null);
 const running=useRef(false);
 const request=useRef<AbortController|null>(null);
 const token=useMemo(()=>async()=>{
  const {data,error}=await supabase.auth.getSession();
  if(error||!data.session||data.session.user.id!==auth.user?.id)return null;
  return data.session.access_token;
 },[auth.user?.id]);
 const client=useMemo(()=>maakConnectPublicatieClient(token),[token]);
 const objectConfigClient=useMemo(()=>maakObjectConfigClient(token),[token]);
 const versioned=import.meta.env.VITE_CONNECT_VERSIONED_TERMS_ENABLED==='true';
 const typedClient=useMemo(()=>maakTypedObjectConfigClient(token),[token]);
 const typedReview=workspace?.termsMode==='typed_v1'||(import.meta.env.VITE_CONNECT_TYPED_TERMS_REVIEW_ENABLED==='true'&&typeof window!=='undefined'&&window.location.hostname.endsWith('.invalid'));
 const termsBlocked=workspace?.termsMode==='geblokkeerd';
 const publicationBlocked=termsBlocked||workspace?.termsMode==='voorbereiding';
 const allowed=auth.heeftToegang&&!auth.loading&&Boolean(auth.user);
 useEffect(()=>{
  request.current?.abort();setWorkspace(null);setError(false);
  if(!allowed){setBusy(false);return;}
  const ctrl=new AbortController();request.current=ctrl;setBusy(true);
  void client.lees(objectId,ctrl.signal).then(value=>{if(!ctrl.signal.aborted)setWorkspace(value);})
   .catch(()=>{if(!ctrl.signal.aborted)setError(true);})
   .finally(()=>{if(!ctrl.signal.aborted)setBusy(false);});
  return()=>{request.current?.abort();};
 },[client,objectId,allowed,refresh]);
 async function command(cmd:PublicatieCommand){
  if(!allowed||busy||running.current||!workspace||workspace.objectId!==objectId)return {ok:false};
  request.current?.abort();const ctrl=new AbortController();request.current=ctrl;
  running.current=true;setBusy(true);setError(false);
  try{
   const value=await client.voerUit(objectId,cmd,ctrl.signal);
   if(ctrl.signal.aborted)return {ok:false};
   setWorkspace(value);return {ok:true,conceptId:value.concept?.id};
  }catch{if(!ctrl.signal.aborted){setWorkspace(null);setError(true);}return {ok:false};}
  finally{running.current=false;if(!ctrl.signal.aborted)setBusy(false);}
 }
 const object=store.getObjectById(objectId);
 const standaard=isPublicatie&&object&&object.id===objectId&&!workspace?.concept&&!object.softDeletedAt&&!object.isArchived?maakStandaardConcept(object,objectId,store.getFotosVoorObject(objectId),store.getDocumentenVoorObject(objectId),locatie??(object.anoniem?'regio':'plaats')):null;
 const voorstellen=isPublicatie&&object?maakDossierVoorstellen(object,objectId,workspace?.kenmerken?.oppervlakteType):undefined;
 if(!allowed)return null;
 return <div className="section-card p-4 sm:p-5 space-y-4 min-w-0">
  <p className="text-sm text-muted-foreground">{isPublicatie?'Beheer de informatie, documenten en voorwaarden die je extern beschikbaar stelt.':'Beheer het verkopersmandaat en de afzonderlijke digitale akkoordprocedure.'}</p>
  {busy&&!workspace&&<p role="status" className="text-sm">{isPublicatie?'Publicatiegegevens laden…':'Mandaatgegevens laden…'}</p>}
  {error&&<div role="alert" className="space-y-2"><p className="text-sm">Gegevens zijn niet beschikbaar of de opdracht kon niet worden bevestigd. De actuele status is onbekend.</p><Button variant="outline" onClick={()=>setRefresh(n=>n+1)}>Opnieuw laden</Button></div>}
  {isPublicatie&&!busy&&!error&&workspace&&!workspace.concept&&<div className="space-y-2"><p className="text-sm">Voor dit object is nog geen publicatie aangemaakt.</p>{standaard&&<><label className="block text-sm">Locatieweergave<select className="block w-full border rounded-md bg-background p-2" value={locatie??(object?.anoniem?'regio':'plaats')} onChange={e=>setLocatie(e.target.value as Locatieweergave)}><option value="adres">Volledig adres</option><option value="plaats">Plaats</option><option value="regio">Regio</option><option value="verborgen">Locatie op aanvraag</option></select></label><p className="text-sm font-medium">{standaard.inhoud.titel}</p><p className="text-xs text-muted-foreground">Standaardconcept uit het dossier. Geen publicatie of toestemming wordt automatisch verleend.</p><Button onClick={()=>void (async()=>{const result=await command({actie:'aanmaken_standaard',inhoud:standaard.inhoud,kenmerken:standaard.kenmerken,mediaVoorselectie:standaard.mediaVoorselectie});if(result.ok&&result.conceptId)setNieuwConcept({id:result.conceptId,standaard});})()}>Standaardconcept aanmaken</Button></>}</div>}
  {isPublicatie&&workspace?.concept&&nieuwConcept?.id===workspace.concept.id&&!error&&<div className="border rounded-md p-3 space-y-1 text-sm"><strong>Controleer het standaardconcept</strong>{nieuwConcept.standaard.waarschuwingen.map(w=><p key={w}>{w}</p>)}</div>}
  {isPublicatie&&workspace?.concept?.status==='gepubliceerd'&&workspace.brochureStatus&&!error&&<div className="border rounded-md p-3 flex flex-wrap gap-2 items-center justify-between"><p className="text-sm">Brochure: {({wachtrij:'In wachtrij',bezig:'Wordt gegenereerd',gereed:'Gegenereerd — actuele downloadrechten worden afzonderlijk gecontroleerd',mislukt:'Generatie mislukt — interne opvolging nodig',vervallen:'Niet meer actueel'})[workspace.brochureStatus]}</p><Button size="sm" variant="outline" disabled={busy} onClick={()=>setRefresh(n=>n+1)}>Status vernieuwen</Button></div>}
  {workspace&&!error&&<div className="rounded-lg border p-3 space-y-3"><div className="flex flex-wrap gap-3 justify-between"><div><p className="text-xs text-muted-foreground">Bito Connect · publicatiestatus</p><p className="font-semibold">{workspace.concept?({concept:'Concept',gepubliceerd:'Gepubliceerd',gepauzeerd:'Gepauzeerd',gearchiveerd:'Gearchiveerd'})[workspace.concept.status]:'Nog geen concept'}</p></div><div><p className="text-xs text-muted-foreground">Mandaat</p><p className="text-sm font-medium">{workspace.mandaat?({ontbreekt:'Ontbreekt',akkoord:'Akkoord geregistreerd',actief:'Actief',verlopen:'Verlopen',opgezegd:'Opgezegd',toestemming_vervallen:'Toestemming vervallen'})[workspace.mandaat.status]:'Niet geladen'}</p></div></div>{isPublicatie?<nav aria-label="Gerelateerde dossieronderdelen" className="flex flex-wrap gap-3 text-sm"><Link className="text-primary underline" to={dossierHref('dossier','#connect-mandaat')}>Verkopersmandaat</Link><Link className="text-primary underline" to={dossierHref('dealflow','#connect-reacties')}>Commerciële reacties</Link><Link className="text-primary underline" to={dossierHref('dossier','#connect-akkoorden')}>Akkoordhistorie</Link></nav>:<Link className="text-primary underline text-sm" to={dossierHref('publicatie')}>Naar publicatie</Link>}</div>}

  {!isPublicatie&&workspace&&!error&&<section aria-label="Verkopersmandaat" className="space-y-3"><ConnectMandaat key={objectId+':'+(workspace.mandaat&&workspace.mandaat.status!=='ontbreekt'?workspace.mandaat.id+':'+workspace.mandaat.status:'none')} workspace={workspace} busy={busy} onCommand={command}/>
  <ConnectMandaatVerlenging key={objectId} workspace={workspace} busy={busy} onCommand={command}/>
  <ConnectMandaatLink key={objectId+':'+auth.user?.id} workspace={workspace} onChanged={()=>setRefresh(n=>n+1)}/></section>}
  {isPublicatie&&workspace?.concept&&!error&&<section aria-label="Publicatie en documenten" className="min-w-0"><PublicatieBeheer key={workspace.termsMode??'legacy'} publicationBlocked={publicationBlocked} termsBlocked={termsBlocked} mandaatGeldig={workspace.mandaat?.status==='actief'||(workspace.mandaat?.status==='akkoord'&&(!workspace.mandaat.start||Date.parse(workspace.mandaat.start)<=Date.now()))} voorstellen={voorstellen} concept={workspace.concept} presentatie={projectPresentatie(workspace.kenmerken)} relatieOpties={workspace.relatieOpties} accountOpties={workspace.accountOpties}
    versionedClient={versioned&&!typedReview&&!termsBlocked?objectConfigClient:undefined} typedReviewClient={typedReview&&!termsBlocked?typedClient:undefined} kenmerken={workspace.kenmerken} voorwaarden={workspace.voorwaarden??null} mediaSelectie={workspace.mediaSelectie} mediaOpties={dossierMediaOpties(objectId,store.getFotosVoorObject(objectId),store.getDocumentenVoorObject(objectId))} mediaVoorselectie={workspace.mediaVoorselectie??undefined} parentBusy={busy}
    onToestemmingKoppelen={()=>command({actie:'toestemming_koppelen',id:workspace.concept!.id,expectedRevision:workspace.concept!.revision})} onOpslaanGeheel={input=>command({actie:'opslaan_geheel',...input})} onOpslaan={input=>command({actie:'opslaan',...input})} onStatus={input=>command(input.actie==='publiceren'?{actie:'publiceren',id:input.id,expectedRevision:input.expectedRevision,expectedConfigRevision:input.expectedConfigRevision}:{actie:input.actie,id:input.id,expectedRevision:input.expectedRevision})}/></section>}


 </div>;
}
